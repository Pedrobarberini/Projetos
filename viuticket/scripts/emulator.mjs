import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { seats, media } from "../functions/catalog.js";
import config from "../wrangler.json" with { type: "json" };

export async function emulate({
  persistent = false,
  origins = [],
  storageKey,
} = {}) {
  const bundle = await build({
    entryPoints: [storageKey ? config.main : "api/local.js"],
    bundle: true,
    format: "esm",
    write: false,
  });
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({
      modules: true,
      script: bundle.outputFiles[0].text,
      compatibilityDate: config.compatibility_date,
      host: "127.0.0.1",
      port: 0,
      cf: false,
      d1Databases: ["DB"],
      r2Buckets: ["MEDIA"],
      bindings: storageKey
        ? { VIUTICKET_STORAGE_KEY: storageKey }
        : { ALLOWED_ORIGINS: origins.join(",") },
    }),
    resourcePersistencePath: persistent ? ".wrangler/dev" : undefined,
  });
  try {
    const db = await mf.getD1Database("DB");
    const sql = await readFile("migrations/0001_orders.sql", "utf8");
    await db.batch(
      sql
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => db.prepare(s)),
    );
    const r2 = await mf.getR2Bucket("MEDIA");
    await r2.put(media.stage.key, await readFile("show.jpg"));
    await r2.put(media.layout.key, JSON.stringify(seats));
    return mf;
  } catch (err) {
    await mf.dispose();
    throw err;
  }
}
