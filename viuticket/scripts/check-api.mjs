import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { seats } from "../functions/catalog.js";
import { initializeApp, deleteApp } from "firebase/app";
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signOut,
} from "firebase/auth";

assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8086");
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
const docs =
  "http://127.0.0.1:8086/v1/projects/demo-viuticket/databases/(default)/documents";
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
for (const method of ["GET", "PATCH", "DELETE"]) {
  const res = await fetch(docs + "/events/0", {
    method,
    headers: { "Content-Type": "application/json" },
    body: method === "PATCH" ? JSON.stringify({ fields: {} }) : undefined,
  });
  assert.equal(res.status, 403, "Acesso direto ao banco: " + method);
}
assert.equal((await fetch(docs + "/events")).status, 403);
const other = sessions[1 - winner];
const book = (token, show, ...ids) =>
  api("orders", token, {
    id: crypto.randomUUID(),
    show,
    items: ids.map((seat) => ({ seat, rate: 1 })),
  });
assert.equal((await book(other, 0, 110, 109)).status, 409);
assert.deepEqual(await (await api("availability")).json(), [
  { show: 0, seat: 109 },
]);
assert.equal((await book(other, 1, 109)).status, 201);
assert.equal(
  (
    await api("orders", sessions[winner], {
      ...orders[winner],
      items: [{ seat: 110, rate: 1 }],
    })
  ).status,
  409,
);

// Admin local apenas no emulador. Antecipe a expiração sem esperar 15 minutos.
const admin = {
  Authorization: "Bearer owner",
  "Content-Type": "application/json",
};
const event = await (
  await fetch(docs + "/events/0", { headers: admin })
).json();
assert.equal(
  Number(event.fields.holds.mapValue.fields["109"].integerValue) -
    receipt.createdAt,
  15 * 60000,
);
event.fields.holds.mapValue.fields["109"].integerValue = "0";
const expire = await fetch(docs + "/events/0", {
  method: "PATCH",
  headers: admin,
  body: JSON.stringify({ fields: event.fields }),
});
assert.equal(expire.status, 200);
assert.deepEqual(await (await api("availability")).json(), [
  { show: 1, seat: 109 },
]);
assert.equal((await book(other, 0, 109)).status, 201);
assert.deepEqual(await (await api("orders", sessions[winner])).json(), [
  receipt,
]);
console.log(
  "Hosting, Functions, Firestore, regras, concorrência e expiração verificados.",
);

// Dois dispositivos independentes e uma segunda conta no Auth Emulator.
const devices = ["computador", "celular", "outra-conta"].map((name) => {
  const app = initializeApp(
    { projectId: "demo-viuticket", apiKey: "demo-key" },
    name,
  );
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  return auth;
});
async function login(auth, sub) {
  const credential = GoogleAuthProvider.credential(
    JSON.stringify({ sub, email: sub + "@example.com", email_verified: true }),
  );
  const result = await signInWithCredential(auth, credential);
  return result.user.getIdToken();
}
try {
  const [pc, phone, otherUser] = await Promise.all([
    login(devices[0], "cliente"),
    login(devices[1], "cliente"),
    login(devices[2], "outra"),
  ]);
  assert.equal(devices[0].currentUser.uid, devices[1].currentUser.uid);
  assert.notEqual(devices[0].currentUser.uid, devices[2].currentUser.uid);
  assert.equal((await api("orders", "invalido")).status, 401);
  const saved = await book(pc, 2, 110);
  assert.equal(saved.status, 201, "A reserva com login Google deve funcionar");
  const loggedReceipt = await saved.json();
  const history = async (token) => {
    const res = await api("orders", token);
    assert.equal(res.status, 200);
    return res.json();
  };
  assert.deepEqual(await history(phone), [loggedReceipt]);
  assert.deepEqual(await history(otherUser), []);
  assert.equal((await book(otherUser, 2, 110)).status, 409);
  const session = sessions[winner];
  assert.equal((await api("orders/import", other, { session })).status, 403);
  assert.equal(
    (await api("orders/import", phone, { session: "bad" })).status,
    400,
  );
  assert.deepEqual(await history(session), [receipt]);
  const before = await (await api("availability")).json();
  const transfer = { session, ids: [receipt.id] };
  assert.equal(
    (await api("orders/import", phone, { session, ids: [crypto.randomUUID()] }))
      .status,
    409,
  );
  const move = await api("orders/import", phone, transfer);
  assert.equal(move.status, 200);
  assert.deepEqual(await move.json(), { imported: 1 });
  assert.deepEqual(await history(session), []);
  assert.deepEqual(
    await (await api("orders/import", otherUser, transfer)).json(),
    { imported: 0 },
  );
  assert.deepEqual(await history(otherUser), []);
  assert.deepEqual(await (await api("availability")).json(), before);
  await signOut(devices[0]);
  assert.equal(devices[0].currentUser, null);
  assert.deepEqual(await history(await login(devices[0], "cliente")), [
    loggedReceipt,
    receipt,
  ]);
  const direct = await fetch(docs + "/events/2", {
    headers: { Authorization: "Bearer " + pc },
  });
  assert.equal(direct.status, 403);
  console.log(
    "Login Google em dois dispositivos, isolamento, importação e saída verificados no emulador.",
  );
} finally {
  await Promise.all(devices.map((a) => deleteApp(a.app)));
}
