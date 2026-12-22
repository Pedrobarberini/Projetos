import { build } from "vite";
import { pnpm } from "./pnpm.mjs";
import "./prepare-media.mjs";

process.env.VITE_API_URL = "/api";
await build({ logLevel: "warn" });
pnpm([
  "dlx",
  "firebase-tools@16.0.1",
  "emulators:exec",
  "--project",
  "demo-viuticket",
  "--only",
  "hosting,functions,firestore",
  "node scripts/check-api.mjs",
]);
