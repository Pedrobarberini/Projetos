import { readFile } from "node:fs/promises";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { holdMinutes, seats, shows, blocked } from "./catalog.js";
import { sameLayout, capacity, maxCapacity } from "./layout.js";
import {
  initial,
  eventTime,
  validateEvent,
  ticketCents,
  snapshot,
} from "./program.js";

const db = getFirestore(initializeApp());
const events = shows.map((_, i) => db.collection("events").doc(String(i)));
const program = db.doc("program/current");
const catalog = (doc) => doc.get("events") ?? initial;
const active = (e) => e.published && eventTime(e) > Date.now();
const art = (id, kind) => db.doc("art/" + id + "-" + kind);
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const conflict = () =>
  json({ message: "Confira a disponibilidade e o pedido." }, 409);

function orders(owner) {
  // O hash recebido da API é base64. Use a variante sem barras em caminhos.
  const key = Buffer.from(owner, "base64").toString("base64url");
  return db.collection("sessions").doc(key).collection("orders");
}

function receipt({ id, show, items, cents, createdAt, event }) {
  return {
    id,
    show,
    ids: items.map((t) => t.seat),
    total: cents / 100,
    createdAt,
    event: event ?? snapshot(initial[show]),
  };
}

// Mova os pedidos somente mediante prova da sessão de origem e da conta de
// destino. Uma segunda conta não pode importar os mesmos recibos.
async function importOrders({ owner, guest, ids }) {
  return db.runTransaction(async (tx) => {
    const source = await tx.get(
      orders(guest).orderBy("createdAt", "desc").limit(50),
    );
    if (source.empty) return json({ imported: 0 });
    // Uma outra aba pode ter alterado a lista depois da revisão.
    if (
      source.size !== ids.length ||
      source.docs.some((doc) => !ids.includes(doc.id))
    )
      return conflict();
    const targets = source.docs.map((doc) => orders(owner).doc(doc.id));
    const existing = await tx.getAll(...targets);
    if (existing.some((doc) => doc.exists)) return conflict();
    source.docs.forEach((doc, index) => {
      tx.create(targets[index], doc.data());
      tx.delete(doc.ref);
    });
    return json({ imported: source.size });
  });
}

// O primeiro bloco mantém o endereço das ocupações criadas antes do editor.
const blockOf = (seat) => Math.floor(seat / 2048);
async function occupancy(show, tx) {
  const first = db.doc("events/" + show),
    rest = first.collection("blocks");
  const [base, others] = await Promise.all(
    tx ? [tx.get(first), tx.get(rest)] : [first.get(), rest.get()],
  );
  return [base, ...others.docs];
}
async function reserve({ id, owner, show, items, revision }) {
  const order = orders(owner).doc(id);
  const event = db.doc("events/" + show);
  // A confirmação e todos os blocos afetados fazem parte da mesma transação.
  return db.runTransaction(async (tx) => {
    const [previous, listing] = await tx.getAll(order, program);
    if (previous.exists) {
      const saved = previous.data();
      const same =
        saved.show === show &&
        saved.items.length === items.length &&
        items.every(
          (t, i) =>
            t.seat === saved.items[i].seat && t.rate === saved.items[i].rate,
        );
      return same ? json(receipt(saved)) : conflict();
    }
    // Recalcule o relógio inclusive nas repetições da transação pelo Firestore.
    const createdAt = Date.now();
    const details = catalog(listing)[show];
    if (!details || !active(details) || details.revision !== revision)
      return json(
        {
          message:
            "O evento mudou ou saiu de venda. Atualize a página antes de reservar.",
        },
        412,
      );
    const limit = capacity(details);
    if (
      items.some(
        (t) =>
          t.seat >= limit ||
          (details.demoBlocked !== false && blocked(show, t.seat)),
      )
    )
      return json({ message: "Cadeira fora da planta ou bloqueada." }, 400);
    const keys = [...new Set(items.map((t) => blockOf(t.seat)))].sort(
      (a, b) => a - b,
    );
    const docs = await tx.getAll(
      ...keys.map((key) =>
        key === 0 ? event : event.collection("blocks").doc(String(key)),
      ),
    );
    const cents = items.reduce(
      (sum, t) => sum + ticketCents(details, t.seat, t.rate),
      0,
    );
    const blocks = docs.map((doc) => doc.get("holds") ?? {});
    for (const { seat } of items) {
      const holds = blocks[keys.indexOf(blockOf(seat))];
      if (holds[seat] > createdAt) return conflict();
      holds[seat] = createdAt + holdMinutes * 60000;
    }
    blocks.forEach((holds, index) => {
      for (const [seat, until] of Object.entries(holds))
        if (until <= createdAt) delete holds[seat];
      tx.set(docs[index].ref, { holds });
    });
    const data = {
      id,
      show,
      items,
      cents,
      createdAt,
      event: snapshot(details),
    };
    tx.create(order, data);
    return json(receipt(data), 201);
  });
}

async function save(input) {
  let details;
  const images = {};
  try {
    details = validateEvent(input);
    for (const kind of ["cover", "banner", "plan"]) {
      const bytes = input.images?.[kind];
      if (bytes === undefined) continue;
      if (
        typeof bytes !== "string" ||
        bytes.length > (kind === "plan" ? 900000 : 420000) ||
        !bytes.startsWith("/9j/")
      )
        throw new Error("Imagem JPEG inválida ou muito grande.");
      const jpeg = Buffer.from(bytes, "base64");
      if (jpeg.length < 40 || jpeg.readUInt16BE(jpeg.length - 2) !== 0xffd9)
        throw new Error("Imagem incompleta.");
      images[kind] = jpeg;
    }
  } catch (e) {
    return json({ message: e.message }, 400);
  }
  return db.runTransaction(async (tx) => {
    const list = [...catalog(await tx.get(program))];
    const adding = input.id === null;
    const id = adding ? list.length : input.id;
    if (!Number.isInteger(id) || id < 0 || id >= 100)
      return json(
        { message: "Limite de 100 eventos ou código inválido." },
        400,
      );
    const old = list[id];
    if (!adding && (!old || old.revision !== input.revision))
      return json(
        { message: "O evento foi alterado em outra aba. Reabra o cadastro." },
        409,
      );
    if (old?.drawing && !Object.hasOwn(input, "drawing"))
      return json(
        {
          message:
            "Atualize o painel antes de alterar um evento com planta baixa.",
        },
        409,
      );
    if (
      (details.drawing && !images.plan && !old?.drawing) ||
      (!details.drawing && images.plan)
    )
      return json(
        { message: "Envie a planta baixa e marque o palco e os setores." },
        400,
      );
    const resized = old && !sameLayout(old, details);
    if (resized) {
      const blocks = await occupancy(id, tx);
      if (
        blocks.some((doc) =>
          Object.values(doc.get("holds") ?? {}).some(
            (expiry) => expiry > Date.now(),
          ),
        )
      )
        return json(
          {
            message:
              "Ainda há reservas ativas neste mapa. Aguarde o fim dos prazos antes de alterar a planta.",
          },
          409,
        );
    }
    const slug =
      old?.slug ||
      (details.title
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "evento") +
        "-" +
        id;
    const event = {
      ...details,
      demoBlocked:
        !resized && !!old && (old.demoBlocked ?? id < initial.length),
      id,
      slug,
      revision: (old?.revision ?? 0) + 1,
      cover: !!(images.cover || old?.cover),
      banner: !!(images.banner || old?.banner),
    };
    if (event.published && eventTime(event) <= Date.now())
      return json({ message: "Escolha uma data futura para publicar." }, 400);
    if (event.published && !event.cover && !initial[id])
      return json({ message: "Adicione uma capa para publicar." }, 400);
    list[id] = event;
    if (old?.drawing && !details.drawing) tx.delete(art(id, "plan"));
    for (const [kind, jpeg] of Object.entries(images))
      tx.set(art(id, kind), { jpeg });
    tx.set(program, { events: list });
    return json(event, adding ? 201 : 200);
  });
}
export async function runFirestore(operation, data) {
  switch (operation) {
    case "profile": {
      const ref = db
        .collection("viewHeights")
        .doc(Buffer.from(data.owner, "base64").toString("base64url"));
      if (data.heightCm === undefined) {
        const record = await ref.get();
        return json({ heightCm: record.get("heightCm") ?? null });
      }
      if (data.heightCm === null) await ref.delete();
      else await ref.set({ heightCm: data.heightCm });
      return json({ heightCm: data.heightCm });
    }
    case "catalog":
      return json(catalog(await program.get()).filter(active));
    case "adminEvents":
      return json(catalog(await program.get()));
    case "save":
      return save(data);
    case "art": {
      if (data.kind === "plan" && !data.admin) return json({}, 404);
      const [listing, image] = await db.getAll(
        program,
        art(data.id, data.kind),
      );
      const event = catalog(listing)[data.id];
      if (!image.exists || !event || (!data.admin && !active(event)))
        return json({}, 404);
      return new Response(image.get("jpeg"), {
        headers: {
          "Content-Type": "image/jpeg",
          "Cache-Control": data.admin ? "no-store" : "public,max-age=60",
        },
      });
    }
    case "reservations": {
      const result = await db
        .collectionGroup("orders")
        .orderBy("createdAt", "desc")
        .limit(200)
        .get();
      return json(
        result.docs
          .filter((doc) => doc.ref.parent.parent?.parent.id === "sessions")
          .map((doc) => receipt(doc.data())),
      );
    }
    case "layout":
      return json(seats);
    case "stage":
      return new Response(
        await readFile(new URL("./show.jpg", import.meta.url)),
        {
          headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control": "public, max-age=3600",
          },
        },
      );
    case "availability": {
      const docs = data ? await occupancy(data.id) : await db.getAll(...events);
      const now = Date.now();
      if (data?.compact) {
        // Um bit por cadeira nas arenas grandes. Omita os bytes vazios do fim.
        const bits = Buffer.alloc(Math.ceil(maxCapacity / 8));
        let end = 0;
        for (const doc of docs) {
          const holds = doc.get("holds") ?? {};
          for (const seat in holds) {
            if (holds[seat] <= now) continue;
            const byte = Number(seat) >> 3;
            bits[byte] |= 1 << (Number(seat) & 7);
            end = Math.max(end, byte + 1);
          }
        }
        return json({ bits: bits.toString("base64", 0, end) });
      }
      return json(
        docs.flatMap((doc) =>
          Object.entries(doc.get("holds") ?? {})
            .filter(([, until]) => until > now)
            .map(([seat]) => ({
              show: data?.id ?? Number(doc.id),
              seat: Number(seat),
            })),
        ),
      );
    }
    case "reserve":
      return reserve(data);
    case "import":
      return importOrders(data);
    case "history": {
      const history = await orders(data.owner)
        .orderBy("createdAt", "desc")
        .limit(50)
        .get();
      return json(history.docs.map((doc) => receipt(doc.data())));
    }
    default:
      return json({ message: "Operação inexistente." }, 404);
  }
}
