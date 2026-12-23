import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { checkService } from "./check-service.mjs";

const site = new URL(process.argv[2]);
async function check(path, local = path) {
  const url = new URL(path, site);
  assert.equal(url.origin, site.origin);
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200, path);
  const actual = Buffer.from(await response.arrayBuffer());
  const expected = await readFile(
    local === "/" ? "dist/index.html" : "dist" + local,
  );
  assert.ok(actual.equals(expected), "Versão diferente em " + path);
  return actual.toString("utf8");
}
const html = await check("/");
assert.match(await check("/admin", "/admin.html"), /Painel administrativo/);
assert.match(html, /Eventos em São Paulo/);
await Promise.all(
  ["/eventos", "/evento/aurora-live-tour", "/evento/festival-neon/lugares"].map(
    (path) => check(path, "/"),
  ),
);
assert.match(html, /ViuTicket/);
assert.match(html, /Visão 3D/);
const paths = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
  (m) => m[1],
);
assert.ok(paths.some((path) => path.endsWith(".js")));
assert.ok(paths.some((path) => path.endsWith(".css")));
const assets = await readdir("dist/assets", {
  recursive: true,
  withFileTypes: true,
});
const files = assets
  .filter((file) => file.isFile())
  .map(
    (file) =>
      "/" +
      relative("dist", join(file.parentPath, file.name)).replaceAll(sep, "/"),
  );
for (const path of paths)
  assert.ok(files.includes(path), "Arquivo ausente: " + path);
await Promise.all(files.map((path) => check(path)));
console.log(`HTML e ${files.length} arquivos conferidos em ${site.href}`);
if (process.argv.includes("--connected")) {
  await checkService(site.origin);
  const config = await fetch(new URL("/__/firebase/init.json", site), {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(config.status, 200);
  const { projectId, authDomain, apiKey } = await config.json();
  assert.equal(projectId, "viuticket-286d25af0e");
  assert.equal(authDomain, projectId + ".firebaseapp.com");
  assert.ok(apiKey);
  assert.ok(
    files.some(
      (file) => file.startsWith("/assets/auth-") && file.endsWith(".js"),
    ),
  );
  const handler = await fetch("https://" + authDomain + "/__/auth/handler", {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(handler.status, 200);
  console.log(
    "Configuração e página de retorno do Firebase Authentication conferidas.",
  );
}
