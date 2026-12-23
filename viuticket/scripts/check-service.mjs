import assert from "node:assert/strict";
import { seats } from "../functions/catalog.js";

export async function checkService(url) {
  async function request(path, status = 200, headers = {}) {
    const response = await fetch(url + "/api/" + path, {
      headers,
      signal: AbortSignal.timeout(30000),
      redirect: "error",
    });
    assert.equal(response.status, status, path + " HTTP " + response.status);
    return response;
  }
  assert.deepEqual(await (await request("layout")).json(), seats);
  const availability = await request("availability");
  assert.match(availability.headers.get("cache-control") ?? "", /no-store/);
  assert.ok(Array.isArray(await availability.json()));
  const photo = await request("stage");
  assert.match(photo.headers.get("content-type") ?? "", /image\/jpeg/);
  assert.ok((await photo.arrayBuffer()).byteLength);
  await request("orders", 401);
  assert.ok(Array.isArray(await (await request("catalog")).json()));
  await request("admin/events", 401);
  await request("admin/reservations", 403, {
    Authorization: "Bearer " + crypto.randomUUID(),
  });
  await request("orders", 401, { Authorization: "Bearer invalid" });
  console.log(
    "Planta, disponibilidade, foto e acesso ao histórico conferidos em " + url,
  );
}
