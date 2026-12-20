import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { build } from "vite";
import config from "../wrangler.json" with { type: "json" };
import { seats, media } from "../catalog.js";

const [project, dbId] = process.argv.slice(2);
const dryRun = project === "--dry-run";
if (
  !dryRun &&
  (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project || "") ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(dbId || ""))
) {
  console.error("Uso: pnpm run publicar ID_DO_FIREBASE UUID_DO_D1");
  process.exit(1);
}
const site = dryRun ? "vibra-exemplo" : project;
const origins = [`https://${site}.web.app`, `https://${site}.firebaseapp.com`];
const firebase = (...args) =>
  execFileSync(
    "pnpm",
    [
      "dlx",
      "firebase-tools@latest",
      ...args,
      "--project",
      site,
      "--non-interactive",
    ],
    { stdio: "inherit" },
  );
const configPath = "wrangler.release.json";
const cf = (...args) => {
  const output = execFileSync(
    "pnpm",
    ["exec", "wrangler", ...args, "--config", configPath],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
      env: { ...process.env, NO_COLOR: "1", WRANGLER_HIDE_BANNER: "true" },
    },
  );
  console.log(output);
  return output;
};
mkdirSync(".wrangler", { recursive: true });
config.vars = { ALLOWED_ORIGINS: origins.join(",") };
config.d1_databases[0].database_id = dryRun
  ? "00000000-0000-0000-0000-000000000000"
  : dbId;
writeFileSync(configPath, JSON.stringify(config, null, 2));
const layoutFile = ".wrangler/layout.json";
writeFileSync(layoutFile, JSON.stringify(seats));
let url = "https://vibra.example.invalid";
if (dryRun) {
  cf("deploy", "--dry-run");
} else {
  firebase("hosting:sites:list");
  cf("d1", "migrations", "apply", "DB", "--remote");
  for (const [file, obj] of [
    [layoutFile, media.layout],
    ["show.jpg", media.stage],
  ]) {
    cf(
      "r2",
      "object",
      "put",
      config.r2_buckets[0].bucket_name + "/" + obj.key,
      "--remote",
      "--file",
      file,
      "--content-type",
      obj.type,
    );
  }
  const output = cf("deploy");
  url = output.match(
    /https:\/\/vibra-ingressos-api\.[a-z0-9-]+\.workers\.dev\b/i,
  )?.[0];
  if (!url)
    throw new Error("Endereço workers.dev não encontrado. Hosting preservado.");
  for (const [path, type] of [
    ["availability", "application/json"],
    ["layout", "application/json"],
    ["stage", "image/jpeg"],
  ]) {
    const res = await fetch(url + "/api/" + path, {
      headers: { Origin: origins[0] },
      signal: AbortSignal.timeout(15000),
    });
    if (
      !res.ok ||
      res.headers.get("Access-Control-Allow-Origin") !== origins[0] ||
      !res.headers.get("Content-Type")?.includes(type)
    )
      throw new Error("Falha na rota " + path + ". Hosting preservado.");
    if (type === "application/json" && !Array.isArray(await res.json()))
      throw new Error("Resposta inválida em " + path);
  }
}
process.env.VITE_API_URL = url + "/api";
await build({ build: { outDir: dryRun ? ".wrangler/test-site" : "dist" } });
if (!dryRun) firebase("deploy", "--only", "hosting");
