import {
  blocked,
  prices,
  seats,
  shows,
  maxSeats,
  holdMinutes,
} from "./catalog.js";

const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const error = (status, message) => json({ message }, status);
async function ownerKey(value) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return btoa(String.fromCharCode(...new Uint8Array(hash)));
}
async function account(request, verifyGoogle) {
  const token = request.headers
    .get("Authorization")
    ?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return null;
  // Preserve o endereço dos pedidos de visitante anteriores à autenticação.
  if (uuid.test(token))
    return { owner: await ownerKey(token), signedIn: false };
  if (!verifyGoogle || token.length > 8192) return null;
  const uid = await verifyGoogle(token);
  if (!uid) return null;
  return { owner: await ownerKey("firebase:" + uid), signedIn: true };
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
async function book(request, storage, owner) {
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

  return storage("reserve", { id, owner, show, items, cents, now, expires });
}
async function route(request, storage, verifyGoogle) {
  const { pathname } = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (request.method === "GET") {
    if (pathname === "/api/layout") return storage("layout");
    if (pathname === "/api/stage") return storage("stage");
    if (pathname === "/api/availability") return storage("availability");
  }
  const importing = pathname === "/api/orders/import";
  if (!importing && pathname !== "/api/orders")
    return error(404, "Rota inexistente.");
  const identity = await account(request, verifyGoogle);
  if (!identity) return error(401, "Sessão inválida.");
  const { owner } = identity;
  if (importing) {
    if (!identity.signedIn) return error(403, "Entre com o Google.");
    if (request.method !== "POST") return error(405, "Método não permitido.");
    if (
      request.headers.get("Content-Type")?.split(";")[0] !== "application/json"
    )
      return error(415, "Use JSON.");
    const { session, ids } = (await request.json().catch(() => null)) ?? {};
    if (typeof session !== "string" || !uuid.test(session))
      return error(400, "Sessão de visitante inválida.");
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 50 ||
      !ids.every((id) => typeof id === "string" && uuid.test(id)) ||
      new Set(ids).size !== ids.length
    )
      return error(400, "Confira a lista de pedidos.");
    return storage("import", { owner, guest: await ownerKey(session), ids });
  }
  if (request.method === "GET") return storage("history", { owner });
  if (request.method === "POST") return book(request, storage, owner);
  return error(405, "Método não permitido.");
}

export async function handleApi(request, storage, allowed = [], verifyGoogle) {
  const origin = request.headers.get("Origin");
  if (
    origin &&
    !allowed.includes(origin) &&
    origin !== new URL(request.url).origin
  )
    return error(403, "Origem inválida.");
  let response;
  try {
    const result = await route(request, storage, verifyGoogle);
    response = new Response(result.body, { status: result.status });
    for (const name of ["Content-Type", "Cache-Control", "ETag"]) {
      if (result.headers.has(name))
        response.headers.set(name, result.headers.get(name));
    }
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
    response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  }
  return response;
}
