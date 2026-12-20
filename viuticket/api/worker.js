import { runStorage } from "./storage.js";

function authorized(request, key) {
  if (!key || key.length < 32) return false;
  const encoder = new TextEncoder();
  const actual = encoder.encode(request.headers.get("Authorization") || "");
  const expected = encoder.encode("Bearer " + key);
  return (
    actual.length === expected.length &&
    crypto.subtle.timingSafeEqual(actual, expected)
  );
}

export default {
  async fetch(request, env) {
    if (
      request.method !== "POST" ||
      new URL(request.url).pathname !== "/storage" ||
      !authorized(request, env.VIUTICKET_STORAGE_KEY)
    )
      return new Response(null, { status: 403 });
    try {
      const { operation, data } = await request.json();
      return await runStorage(env, operation, data);
    } catch {
      return new Response(null, { status: 503 });
    }
  },
};
