import { pnpm } from "./pnpm.mjs";
import { checkService } from "./check-service.mjs";

const project = "viuticket-286d25af0e";
const [target, extra] = process.argv.slice(2);
const dryRun = target === "--dry-run";
if ((!dryRun && target !== project) || extra) {
  throw new Error(
    `Uso: pnpm run publicar --dry-run ou pnpm run publicar ${project}`,
  );
}

// O Actions atualiza apenas o Hosting, depois de conferir a API.
pnpm([
  "dlx",
  "firebase-tools@16.0.1",
  "deploy",
  "--only",
  "firestore,functions:viuticket",
  "--project",
  project,
  "--non-interactive",
  ...(dryRun ? ["--dry-run"] : []),
]);

if (!dryRun) {
  const url =
    "https://southamerica-east1-" +
    project +
    ".cloudfunctions.net/viuticketApi";
  await checkService(url);
  console.log("API publicada e conferida em " + url);
}
