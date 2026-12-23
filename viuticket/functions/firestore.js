import { readFile } from "node:fs/promises";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { holdMinutes, seats, shows } from "./catalog.js";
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

async function reserve({ id, owner, show, items, revision }) {
  const order = orders(owner).doc(id);
  const event = db.doc("events/" + show);
  // Um documento por apresentação, com até 240 prazos, sem dados da sessão.
  // A confirmação do pedido e a ocupação de todas as cadeiras são atômicas.
  return db.runTransaction(async (tx) => {
    const [previous, current, listing] = await tx.getAll(order, event, program);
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
    const cents = items.reduce(
      (sum, t) => sum + ticketCents(details, t.seat, t.rate),
      0,
    );
    const holds = current.get("holds") ?? {};
    if (items.some(({ seat }) => holds[seat] > createdAt)) return conflict();
    for (const [seat, until] of Object.entries(holds)) {
      if (until <= createdAt) delete holds[seat];
    }
    for (const { seat } of items) holds[seat] = createdAt + holdMinutes * 60000;
    const data = {
      id,
      show,
      items,
      cents,
      createdAt,
      event: snapshot(details),
    };
    tx.set(event, { holds });
    tx.create(order, data);
    return json(receipt(data), 201);
  });
}

async function save(input) {
  let details;
  const images = {};
  try {
    details = validateEvent(input);
    for (const kind of ["cover", "banner"]) {
      const bytes = input.images?.[kind];
      if (bytes === undefined) continue;
      if (
        typeof bytes !== "string" ||
        bytes.length > 420000 ||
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
    for (const [kind, jpeg] of Object.entries(images))
      tx.set(art(id, kind), { jpeg });
    tx.set(program, { events: list });
    return json(event, adding ? 201 : 200);
  });
}
export async function runFirestore(operation, data) {
  switch (operation) {
    case "catalog":
      return json(catalog(await program.get()).filter(active));
    case "adminEvents":
      return json(catalog(await program.get()));
    case "save":
      return save(data);
    case "art": {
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
      const docs = data
        ? [await db.doc("events/" + data.id).get()]
        : await db.getAll(...events);
      const now = Date.now();
      return json(
        docs.flatMap((doc) =>
          Object.entries(doc.get("holds") ?? {})
            .filter(([, until]) => until > now)
            .map(([seat]) => ({ show: Number(doc.id), seat: Number(seat) })),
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
