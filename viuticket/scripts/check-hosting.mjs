import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const site = new URL(process.argv[2]);
async function check(path) {
  const url = new URL(path, site);
  assert.equal(url.origin, site.origin);
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200, path);
  const actual = Buffer.from(await response.arrayBuffer());
  const expected = await readFile(
    path === "/" ? "dist/index.html" : "dist" + path,
  );
  assert.ok(actual.equals(expected), "Versão diferente em " + path);
  return actual.toString("utf8");
}
const html = await check("/");
assert.match(html, /ViuTicket/);
assert.match(html, /Visão 3D/);
const paths = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
  (m) => m[1],
);
assert.ok(paths.some((path) => path.endsWith(".js")));
assert.ok(paths.some((path) => path.endsWith(".css")));
await Promise.all(paths.map(check));
console.log("Página pública e arquivos conferidos em " + site.href);
