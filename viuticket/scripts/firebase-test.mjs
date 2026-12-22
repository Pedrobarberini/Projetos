import { build } from "vite";
import { pnpm } from "./pnpm.mjs";
import "./prepare-media.mjs";

process.env.VITE_API_URL = "/api";
process.env.VITE_FIREBASE_AUTH = "emulator";
await build({ logLevel: "warn" });
pnpm([
  "dlx",
  "firebase-tools@16.0.1",
  "emulators:exec",
  "--project",
  "demo-viuticket",
  "--only",
  "auth,hosting,functions,firestore",
  "node scripts/check-api.mjs",
]);
