import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { build } from "vite";
import config from "../wrangler.json" with { type: "json" };
import { seats, media } from "../functions/catalog.js";

const [project, dbId, option, ...extra] = process.argv.slice(2);
const dryRun = project === "--dry-run";
const initialize = option === "--init-storage";
if (
  !dryRun &&
  (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project || "") ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(dbId || "") ||
    (option && !initialize) ||
    extra.length)
) {
  console.error(
    "Uso: pnpm run publicar ID_DO_FIREBASE UUID_DO_D1 [--init-storage]",
  );
  process.exit(1);
}

const configPath = "wrangler.release.json";
function firebase(args, input) {
  execFileSync(
    "pnpm",
    [
      "dlx",
      "firebase-tools@16.0.1",
      ...args,
      "--project",
      project,
      "--non-interactive",
    ],
    { input, stdio: ["pipe", "inherit", "inherit"] },
  );
}
function cf(args, input) {
  const output = execFileSync(
    "pnpm",
    ["exec", "wrangler", ...args, "--config", configPath],
    {
      input,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, NO_COLOR: "1", WRANGLER_HIDE_BANNER: "true" },
    },
  );
  if (args[0] !== "secret") console.log(output);
  return output;
}
const firebaseSecret = "VIUTICKET_STORAGE";
const workerSecret = "VIUTICKET_STORAGE_KEY";
function configureStorage(url) {
  const secrets = JSON.parse(cf(["secret", "list", "--format", "json"]));
  const exists = secrets.some((secret) => secret.name === workerSecret);
  if (exists && initialize)
    throw new Error("O Worker já tem uma chave. Publique sem --init-storage.");
  if (!exists && !initialize)
    throw new Error(
      "Falta a chave do Worker. Confira a conta e a configuração inicial.",
    );
  if (!initialize) return;
  const key = randomBytes(32).toString("hex");
  firebase(
    [
      "functions:secrets:set",
      firebaseSecret,
      "--format",
      "json",
      "--data-file",
      "-",
    ],
    JSON.stringify({ url, key }),
  );
  cf(["secret", "put", workerSecret], key);
}

async function checkApi(base) {
  for (const [path, type] of [
    ["availability", "application/json"],
    ["layout", "application/json"],
    ["stage", "image/jpeg"],
  ]) {
    const res = await fetch(base + "/api/" + path, {
      headers: { Origin: "https://" + project + ".web.app" },
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok || !res.headers.get("Content-Type")?.includes(type))
      throw new Error("Falha em " + path + " (HTTP " + res.status + ").");
    if (type === "application/json" && !Array.isArray(await res.json()))
      throw new Error("Resposta inválida em " + path);
    if (type === "image/jpeg" && !(await res.arrayBuffer()).byteLength)
      throw new Error("Foto indisponível.");
  }
}

mkdirSync(".wrangler", { recursive: true });
config.d1_databases[0].database_id = dryRun
  ? "00000000-0000-0000-0000-000000000000"
  : dbId;
writeFileSync(configPath, JSON.stringify(config, null, 2));
const layoutFile = ".wrangler/layout.json";
writeFileSync(layoutFile, JSON.stringify(seats));
process.env.VITE_API_URL = "/api";
await build({ build: { outDir: dryRun ? ".wrangler/test-site" : "dist" } });
if (dryRun) {
  await import("../functions/index.js");
  cf(["deploy", "--dry-run"]);
} else {
  firebase(["hosting:sites:list"]);
  if (!initialize) firebase(["functions:secrets:get", firebaseSecret]);
  cf(["d1", "migrations", "apply", "DB", "--remote"]);
  for (const [file, obj] of [
    [layoutFile, media.layout],
    ["show.jpg", media.stage],
  ]) {
    cf([
      "r2",
      "object",
      "put",
      config.r2_buckets[0].bucket_name + "/" + obj.key,
      "--remote",
      "--file",
      file,
      "--content-type",
      obj.type,
    ]);
  }
  const output = cf(["deploy"]);
  const url = output.match(
    /https:\/\/viuticket-storage\.[a-z0-9-]+\.workers\.dev\b/i,
  )?.[0];
  if (!url) throw new Error("Endereço workers.dev não encontrado.");
  configureStorage(url);
  firebase(["deploy", "--only", "functions:viuticket"]);
  await checkApi(
    "https://us-central1-" + project + ".cloudfunctions.net/viuticketApi",
  );
  firebase(["deploy", "--only", "hosting"]);
  await checkApi("https://" + project + ".web.app");
}
