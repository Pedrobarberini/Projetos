import { build, preview } from "vite";
import { emulate } from "./emulator.mjs";
const port = 3000;
const origins = [`http://localhost:${port}`, `http://127.0.0.1:${port}`];
const host = process.env.CODEX_PREVIEW_HOST;
if (host) origins.push("https://" + host);
process.env.VITE_API_URL = "/api";
const outDir = ".wrangler/site";
await build({ build: { outDir } });
const worker = await emulate({ persistent: true, origins });
const target = await worker.ready;
const server = await preview({
  build: { outDir },
  preview: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: host ? [host] : [],
    proxy: { "/api": { target: target.origin, changeOrigin: true } },
  },
});
server.printUrls();
