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
export async function inventory(show, limit, byEvent) {
  const compact = byEvent && limit > 2048;
  const status = await request(
    "availability" + (byEvent ? "/" + show : "") + (compact ? "/compact" : ""),
  );
  const result = new Set();
  if (compact) {
    const bytes = atob(status.bits);
    for (let i = 0; i < bytes.length; i++) {
      const value = bytes.charCodeAt(i);
      if (!value) continue;
      for (let bit = 0; bit < 8; bit++) {
        const seat = i * 8 + bit;
        if (seat < limit && value & (1 << bit)) result.add(seat);
      }
    }
  } else
    for (const row of status)
      if (row.seat < limit && row.show === show) result.add(row.seat);
  return result;
}
export const catalog = () => request("catalog");
export const loadProfile = (user) => request("profile", undefined, user);
export const saveHeight = (user, heightCm) =>
  request("profile", { heightCm }, user);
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
