import { media } from "../functions/catalog.js";
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const error = (status, message) => json({ message }, status);
function receipt(row) {
  const items = JSON.parse(row.items);
  return {
    id: row.id,
    show: row.event_id,
    ids: items.map((t) => t.seat),
    total: row.total_cents / 100,
    createdAt: row.created_at,
  };
}

async function reserve(db, { id, owner, show, items, cents, now, expires }) {
  const serialized = JSON.stringify(items);
  try {
    // D1 reverte o lote inteiro se outra sessão já ocupou uma das cadeiras.
    await db.batch([
      db.prepare("DELETE FROM seat_holds WHERE expires_at <= ?").bind(now),
      db
        .prepare(
          "INSERT INTO orders (id,owner,event_id,items,total_cents,created_at) VALUES (?,?,?,?,?,?)",
        )
        .bind(id, owner, show, serialized, cents, now),
      ...items.map((t) =>
        db
          .prepare(
            "INSERT INTO seat_holds (event_id,seat,order_id,expires_at) VALUES (?,?,?,?)",
          )
          .bind(show, t.seat, id, expires),
      ),
    ]);
  } catch (e) {
    const previous = await db
      .prepare("SELECT * FROM orders WHERE id=? AND owner=?")
      .bind(id, owner)
      .first();
    if (previous && previous.items === serialized && previous.event_id === show)
      return json(receipt(previous));
    if (String(e).includes("UNIQUE constraint failed"))
      return error(
        409,
        "Uma das cadeiras já está ocupada. Confira o mapa atualizado.",
      );
    throw e;
  }
  return json(
    receipt({
      id,
      event_id: show,
      items: serialized,
      total_cents: cents,
      created_at: now,
    }),
    201,
  );
}

// Só o servidor pode escolher uma operação. Nenhum cliente envia SQL ou chaves R2.
export async function runStorage(env, operation, data) {
  switch (operation) {
    case "layout":
    case "stage": {
      const file = media[operation];
      const obj = await env.MEDIA.get(file.key);
      if (!obj) return error(404, "Mídia indisponível.");
      return new Response(obj.body, {
        headers: {
          "Content-Type": file.type,
          "Cache-Control": "public, max-age=600",
          ETag: obj.httpEtag,
        },
      });
    }

    case "availability": {
      const { results } = await env.DB.prepare(
        "SELECT event_id AS show,seat FROM seat_holds WHERE expires_at>?",
      )
        .bind(Date.now())
        .all();

      return json(results);
    }
    case "history": {
      const { results } = await env.DB.prepare(
        "SELECT * FROM orders WHERE owner=? ORDER BY created_at DESC LIMIT 50",
      )
        .bind(data.owner)
        .all();
      return json(results.map(receipt));
    }
    case "reserve":
      return reserve(env.DB, data);
    default:
      return error(404, "Operação indisponível.");
  }
}
