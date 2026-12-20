import { onRequest } from "firebase-functions/v2/https";
import { defineJsonSecret } from "firebase-functions/params";
import { handleApi } from "./api.js";

const storage = defineJsonSecret("VIUTICKET_STORAGE");
const local = process.env.FUNCTIONS_EMULATOR === "true";

async function callStorage(operation, data) {
  const { url, key } = storage.value();
  const endpoint = new URL(url);
  if (
    !(
      local &&
      endpoint.hostname === "127.0.0.1" &&
      endpoint.protocol === "http:"
    ) &&
    !(
      endpoint.protocol === "https:" &&
      /^viuticket-storage\.[a-z0-9-]+\.workers\.dev$/.test(endpoint.hostname)
    )
  )
    throw new Error("Destino de armazenamento inválido.");
  const response = await fetch(new URL("/storage", endpoint), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
    body: JSON.stringify({ operation, data }),
    redirect: "error",
    signal: AbortSignal.timeout(8500),
  });
  if (![200, 201, 404, 409].includes(response.status))
    throw new Error("Armazenamento indisponível.");
  return response;
}

export const viuticketApi = onRequest(
  {
    region: "us-central1",
    secrets: [storage],
    invoker: "public",
    minInstances: 0,
    maxInstances: 3,
    timeoutSeconds: 15,
  },
  async (req, res) => {
    const project = process.env.GCLOUD_PROJECT;
    const origins = [
      "https://" + project + ".web.app",
      "https://" + project + ".firebaseapp.com",
    ];
    if (local) origins.push("http://127.0.0.1:5010", "http://localhost:5010");
    if (req.rawBody?.length > 4096) {
      res
        .set("Cache-Control", "no-store")
        .status(413)
        .json({ message: "Pedido muito grande." });
      return;
    }
    const headers = new Headers();
    for (const name of ["Origin", "Content-Type", "Authorization"]) {
      if (req.get(name)) headers.set(name, req.get(name));
    }
    const request = new Request(origins[0] + req.path, {
      method: req.method,
      headers,
      body: req.method === "POST" ? req.rawBody : undefined,
    });
    const response = await handleApi(request, callStorage, origins);
    res.status(response.status);
    response.headers.forEach((value, name) => res.set(name, value));
    res.end(Buffer.from(await response.arrayBuffer()));
  },
);
