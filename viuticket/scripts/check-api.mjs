import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { seats } from "../functions/catalog.js";

const origin = "http://127.0.0.1:5010";
function api(route, token, body) {
  return fetch(origin + "/api/" + route, {
    headers: {
      Origin: origin,
      ...(token && { Authorization: "Bearer " + token }),
      ...(body && { "Content-Type": "application/json" }),
    },
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });
}
assert.equal((await fetch(origin)).status, 200);
const layout = await api("layout");
assert.equal(layout.status, 200);
assert.deepEqual(await layout.json(), seats);
assert.deepEqual(
  Buffer.from(await (await api("stage")).arrayBuffer()),
  await readFile("show.jpg"),
);
assert.equal((await api("orders")).status, 401);
assert.equal(
  (
    await fetch(origin + "/api/orders", {
      headers: { Origin: "https://example.org" },
    })
  ).status,
  403,
);
const sessions = [crypto.randomUUID(), crypto.randomUUID()];
const orders = sessions.map(() => ({
  id: crypto.randomUUID(),
  show: 0,
  items: [{ seat: 109, rate: 0.5 }],
  total: 0.01,
}));
assert.equal(
  (await api("orders", sessions[0], { ...orders[0], items: [] })).status,
  400,
);
const result = await Promise.all(
  sessions.map((token, i) => api("orders", token, orders[i])),
);
assert.deepEqual(result.map((r) => r.status).sort(), [201, 409]);
const winner = result.findIndex((r) => r.status === 201);
const receipt = await result[winner].json();
assert.equal(receipt.total, 120);
assert.deepEqual(
  await (await api("orders", sessions[winner], orders[winner])).json(),
  receipt,
);
assert.deepEqual(await (await api("orders", sessions[winner])).json(), [
  receipt,
]);
assert.deepEqual(await (await api("orders", sessions[1 - winner])).json(), []);
const availability = await api("availability");
assert.match(availability.headers.get("Cache-Control"), /no-store/);
assert.deepEqual(await availability.json(), [{ show: 0, seat: 109 }]);
console.log("Hosting, Cloud Functions, D1 e R2 verificados nos emuladores.");
