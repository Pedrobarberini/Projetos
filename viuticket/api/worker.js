import {
  blocked,
  prices,
  seats,
  shows,
  maxSeats,
  holdMinutes,
  media,
} from "../catalog.js";

const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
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
async function account(request) {
  const token = request.headers
    .get("Authorization")
    ?.match(/^Bearer (\S+)$/)?.[1];
  if (!token || !uuid.test(token)) return null;
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return btoa(String.fromCharCode(...new Uint8Array(hash)));
}
function validate(data) {
  if (
    !data ||
    typeof data.id !== "string" ||
    !uuid.test(data.id) ||
    !Number.isInteger(data.show) ||
    !shows[data.show] ||
    !Array.isArray(data.items) ||
    !data.items.length ||
    data.items.length > maxSeats
  )
    return false;
  const ids = new Set();
  for (const t of data.items) {
    if (
      !Number.isInteger(t?.seat) ||
      !seats[t.seat] ||
      blocked(data.show, t.seat) ||
      ids.has(t.seat) ||
      ![1, 0.5].includes(t.rate)
    )
      return false;
    ids.add(t.seat);
  }
  return true;
}
async function book(request, db, owner) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
    return error(415, "Use JSON.");
  if (Number(request.headers.get("Content-Length")) > 4096)
    return error(413, "Pedido muito grande.");
  let input;
  try {
    const body = await request.text();
    if (body.length > 4096) return error(413, "Pedido muito grande.");
    input = JSON.parse(body);
  } catch {
    return error(400, "JSON inválido.");
  }
  if (!validate(input))
    return error(400, "Verifique os assentos e os tipos de entrada.");
  const { id, show } = input;
  // Só os números das cadeiras e a modalidade entram no cálculo.
  const items = input.items.map(({ seat, rate }) => ({ seat, rate }));
  const cents = items.reduce(
    (sum, t) => sum + prices[seats[t.seat].zone] * 100 * t.rate,
    0,
  );
  const now = Date.now(),
    expires = now + holdMinutes * 60000;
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
async function route(request, env) {
  const { pathname } = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (request.method === "GET") {
    const file =
      pathname === "/api/layout"
        ? media.layout
        : pathname === "/api/stage"
          ? media.stage
          : null;
    if (file) {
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
    if (pathname === "/api/availability") {
      const { results } = await env.DB.prepare(
        "SELECT event_id AS show,seat FROM seat_holds WHERE expires_at>?",
      )
        .bind(Date.now())
        .all();
      return json(results);
    }
  }
  if (pathname !== "/api/orders") return error(404, "Rota inexistente.");
  const owner = await account(request);
  if (!owner) return error(401, "Sessão inválida.");
  if (request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT * FROM orders WHERE owner=? ORDER BY created_at DESC LIMIT 50",
    )
      .bind(owner)
      .all();
    return json(results.map(receipt));
  }
  if (request.method === "POST") return book(request, env.DB, owner);
  return error(405, "Método não permitido.");
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const allowed = env.ALLOWED_ORIGINS?.split(",") || [];
    if (
      origin &&
      !allowed.includes(origin) &&
      origin !== new URL(request.url).origin
    )
      return error(403, "Origem inválida.");
    let response;
    try {
      response = await route(request, env);
    } catch {
      response = error(
        503,
        "Não foi possível consultar a bilheteria. Tente novamente.",
      );
    }
    response.headers.set("Vary", "Origin");
    response.headers.set("X-Content-Type-Options", "nosniff");
    if (origin) {
      response.headers.set("Access-Control-Allow-Origin", origin);
      response.headers.set(
        "Access-Control-Allow-Headers",
        "Authorization, Content-Type",
      );
      response.headers.set(
        "Access-Control-Allow-Methods",
        "GET, POST, OPTIONS",
      );
    }
    return response;
  },
};
