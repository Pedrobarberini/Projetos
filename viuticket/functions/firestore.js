import { readFile } from "node:fs/promises";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { holdMinutes, seats, shows } from "./catalog.js";

const db = getFirestore(initializeApp());
const events = shows.map((_, i) => db.collection("events").doc(String(i)));
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const conflict = () =>
  json({ message: "Confira a disponibilidade e o pedido." }, 409);

function orders(owner) {
  // O hash recebido da API é base64. Use a variante sem barras em caminhos.
  const key = Buffer.from(owner, "base64").toString("base64url");
  return db.collection("sessions").doc(key).collection("orders");
}

function receipt({ id, show, items, cents, createdAt }) {
  return {
    id,
    show,
    ids: items.map((t) => t.seat),
    total: cents / 100,
    createdAt,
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

async function reserve({ id, owner, show, items, cents }) {
  const order = orders(owner).doc(id);
  const event = events[show];
  // Um documento por apresentação, com até 240 prazos, sem dados da sessão.
  // A confirmação do pedido e a ocupação de todas as cadeiras são atômicas.
  return db.runTransaction(async (tx) => {
    const [previous, current] = await tx.getAll(order, event);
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
    const holds = current.get("holds") ?? {};
    if (items.some(({ seat }) => holds[seat] > createdAt)) return conflict();
    for (const [seat, until] of Object.entries(holds)) {
      if (until <= createdAt) delete holds[seat];
    }
    for (const { seat } of items) holds[seat] = createdAt + holdMinutes * 60000;
    const data = { id, show, items, cents, createdAt };
    tx.set(event, { holds });
    tx.create(order, data);
    return json(receipt(data), 201);
  });
}

export async function runFirestore(operation, data) {
  switch (operation) {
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
      const docs = await db.getAll(...events);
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
