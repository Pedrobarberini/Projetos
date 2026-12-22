import { writeFile } from "node:fs/promises";
import { build } from "vite";
import config from "../firebase.json" with { type: "json" };
import { pnpm } from "./pnpm.mjs";

process.env.VITE_API_URL = "";
process.env.VITE_FIREBASE_AUTH = "";
await build();

const { public: directory, ignore, headers } = config.hosting;
if (directory !== "dist") throw new Error("A demonstração só publica dist/.");
const { hosting, ui } = config.emulators;
const demo = {
  hosting: {
    public: directory,
    ignore,
    headers,
    rewrites: config.hosting.rewrites.filter(
      (rule) => rule.destination === "/index.html",
    ),
  },
  emulators: { hosting, ui },
};
const file = "firebase.demo.generated.json";
await writeFile(file, JSON.stringify(demo, null, 2));

if (process.argv.includes("--testar")) {
  pnpm([
    "dlx",
    "firebase-tools@16.0.1",
    "emulators:exec",
    "--config",
    file,
    "--only",
    "hosting",
    "--project",
    "demo-viuticket",
    `node scripts/check-hosting.mjs http://${hosting.host}:${hosting.port}`,
  ]);
}
