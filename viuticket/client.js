import { seats } from "./functions/catalog.js";
export const api = import.meta.env?.VITE_API_URL?.replace(/\/$/, "");
const guestKey = "vibra.session." + api;
let clockOffset = 0;
export const serverNow = () => Date.now() + clockOffset;
export function guestSession() {
  try {
    return localStorage.getItem(guestKey);
  } catch {
    return null;
  }
}
function session() {
  let id = guestSession();
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(guestKey, id);
  }
  return id;
}
async function request(path, body, user) {
  const headers = {};
  if (user || path === "orders" || path === "orders/import") {
    // Uma falha ao renovar o token nunca deve criar um pedido de visitante.
    const token = user ? await user.getIdToken() : session();
    headers.Authorization = "Bearer " + token;
  }
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(api + "/" + path, {
    headers,
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    // A primeira consulta pode incluir a inicialização da função.
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) {
    const err = new Error("Falha na bilheteria");
    err.status = response.status;
    throw err;
  }
  const serverTime = Date.parse(response.headers.get("Date"));
  if (Number.isFinite(serverTime)) clockOffset = serverTime - Date.now();
  return response.json();
}
export const inventory = (id) =>
  request("availability" + (id === undefined ? "" : "/" + id));
export const catalog = () => request("catalog");
export const adminAccess = (user) => request("admin/access", undefined, user);
export const historyForSession = (user) => request("orders", undefined, user);
export const reserve = (payload, user) => request("orders", payload, user);
export const importGuestOrders = (user, session, guests) => {
  if (!user || !session || session !== guestSession())
    throw new Error("A sessão mudou.");
  return request(
    "orders/import",
    { session, ids: guests.map((order) => order.id) },
    user,
  );
};
export async function layout() {
  const data = await request("layout");
  // A numeração e o setor devem corresponder à versão publicada pela API.
  if (
    !Array.isArray(data) ||
    data.length !== seats.length ||
    !data.every(
      (s, i) =>
        s.i === i &&
        s.id === seats[i].id &&
        s.zone === seats[i].zone &&
        s.r === seats[i].r &&
        Number.isFinite(s.x) &&
        Number.isFinite(s.y),
    )
  )
    throw new Error("Planta incompatível.");
  return data;
}
