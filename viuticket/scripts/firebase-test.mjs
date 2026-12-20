import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile, unlink } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { build } from "vite";
import { emulate } from "./emulator.mjs";

process.env.VITE_API_URL = "/api";
await build({ logLevel: "warn" });

const key = randomBytes(32).toString("hex");
const worker = await emulate({ storageKey: key });
const file = "functions/.secret.local";
let written = false;
try {
  const url = (await worker.ready).origin;
  const target = url + "/storage";
  for (const token of ["", "0".repeat(64)]) {
    const res = await fetch(target, {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      body: JSON.stringify({ operation: "availability" }),
    });
    assert.equal(res.status, 403);
  }
  const unknown = await fetch(target, {
    method: "POST",
    headers: { Authorization: "Bearer " + key },
    body: JSON.stringify({ operation: "unknown" }),
  });
  assert.equal(unknown.status, 404);
  await writeFile(
    file,
    "VIUTICKET_STORAGE='" + JSON.stringify({ url, key }) + "'\n",
    {
      mode: 0o600,
      flag: "wx",
    },
  );
  written = true;
  const cli = spawn(
    "pnpm",
    [
      "dlx",
      "firebase-tools@16.0.1",
      "emulators:exec",
      "--project",
      "demo-viuticket",
      "--only",
      "hosting,functions",
      "node scripts/check-api.mjs",
    ],
    { stdio: "inherit" },
  );
  const [status] = await once(cli, "exit");
  if (status !== 0) process.exitCode = 1;
} finally {
  if (written) await unlink(file);
  await worker.dispose();
}
