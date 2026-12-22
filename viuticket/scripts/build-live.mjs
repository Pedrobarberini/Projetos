import { build } from "vite";
import { writeFile } from "node:fs/promises";
import config from "../firebase.json" with { type: "json" };

process.env.VITE_API_URL = "/api";
process.env.VITE_FIREBASE_AUTH = "live";
await build();

const { hosting } = config;
const [api] = hosting.rewrites;
if (
  hosting.public !== "dist" ||
  api.source !== "/api/**" ||
  api.function.functionId !== "viuticketApi" ||
  api.function.region !== "southamerica-east1"
)
  throw new Error("Confira o destino da publicação e a região da API.");

// O Actions só administra o Hosting. Aponte diretamente para o serviço da
// função de 2ª geração, sem depender de permissão para listar as funções.
api.run = { serviceId: "viuticketapi", region: api.function.region };
delete api.function;
await writeFile(
  "firebase.live.generated.json",
  JSON.stringify({ hosting }, null, 2),
);
