import { seats } from "./functions/catalog.js";
export const api = import.meta.env?.VITE_API_URL?.replace(/\/$/, "");
function session() {
  const key = "vibra.session." + api;
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
}
async function request(path, body) {
  const headers = {};
  if (path === "orders") headers.Authorization = "Bearer " + session();
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(api + "/" + path, {
    headers,
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    const err = new Error("Falha na bilheteria");
    err.status = response.status;
    throw err;
  }
  return response.json();
}
export const inventory = () => request("availability");
export const historyForSession = () => request("orders");
export const reserve = (payload) => request("orders", payload);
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
