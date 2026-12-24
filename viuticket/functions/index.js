import { onRequest } from "firebase-functions/v2/https";
import { getAuth } from "firebase-admin/auth";
import { handleApi } from "./api.js";
import { runFirestore } from "./firestore.js";

const local = process.env.FUNCTIONS_EMULATOR === "true";

async function verifyGoogle(token) {
  try {
    const claims = await getAuth().verifyIdToken(token);
    if (
      claims.firebase.sign_in_provider !== "google.com" ||
      !claims.email_verified
    )
      return null;
    const email =
      local && process.env.GCLOUD_PROJECT === "demo-viuticket"
        ? "gestor@example.com"
        : process.env.VIUTICKET_ADMIN_EMAIL;
    return {
      uid: claims.uid,
      admin: !!email && claims.email?.toLowerCase() === email.toLowerCase(),
    };
  } catch (error) {
    if (
      [
        "auth/argument-error",
        "auth/invalid-id-token",
        "auth/id-token-expired",
      ].includes(error.code)
    )
      return null;
    throw error;
  }
}

export const viuticketApi = onRequest(
  {
    region: "southamerica-east1",
    serviceAccount:
      "viuticket-api@viuticket-286d25af0e.iam.gserviceaccount.com",
    invoker: "public",
    minInstances: 0,
    maxInstances: 3,
    timeoutSeconds: 20,
  },
  async (req, res) => {
    const project = process.env.GCLOUD_PROJECT;
    const origins = [
      "https://" + project + ".web.app",
      "https://" + project + ".firebaseapp.com",
    ];
    if (local) origins.push("http://127.0.0.1:5010", "http://localhost:5010");
    if (
      req.rawBody?.length > (req.path === "/api/admin/events" ? 1850000 : 4096)
    ) {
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
    const response = await handleApi(
      request,
      runFirestore,
      origins,
      verifyGoogle,
    );
    res.status(response.status);
    response.headers.forEach((value, name) => res.set(name, value));
    res.end(Buffer.from(await response.arrayBuffer()));
  },
);
