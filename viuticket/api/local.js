import { handleApi } from "../functions/api.js";
import { runStorage } from "./storage.js";

// Apenas para o desenvolvimento com Miniflare. O deploy usa worker.js.
export default {
  fetch(request, env) {
    return handleApi(
      request,
      (operation, data) => runStorage(env, operation, data),
      env.ALLOWED_ORIGINS.split(","),
    );
  },
};
