import { Window } from "happy-dom";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { emulate } from "./scripts/emulator.mjs";
import { setTimeout as pause } from "node:timers/promises";
const online = process.argv.includes("--connected");
const mf = online ? await emulate() : null;
async function until(fn) {
  for (let i = 0; i < 150; i++) {
    if (fn()) return;
    await pause(20);
  }
  throw new Error(
    "Interface não atingiu o estado esperado: " +
      document.querySelector("#body")?.textContent,
  );
}
if (online) {
  globalThis.fetch = (url, opts) => mf.dispatchFetch(url, opts);
}
const window = new Window();
try {
  for (let key of [
    "window",
    "document",
    "Image",
    "Element",
    "SVGElement",
    "localStorage",
    "Node",
    "HTMLElement",
  ])
    Object.defineProperty(globalThis, key, {
      value: window[key],
      configurable: true,
    });
  document.write(
    readFileSync("index.html", "utf8").split('<script type="module"')[0],
  );
  const $ = (s) => document.querySelector(s);
  const code = readFileSync("main.js", "utf8").replace(/^import ['"].*$/gm, "");
  const { build } = await import("esbuild");
  const res = await build({
    stdin: {
      contents: code.replaceAll(
        "import.meta.url",
        JSON.stringify("https://localhost/"),
      ),
      resolveDir: process.cwd(),
    },
    define: {
      "import.meta.env": JSON.stringify(
        online ? { VITE_API_URL: "https://worker.test/api" } : {},
      ),
    },
    bundle: true,
    loader: { ".svg": "dataurl" },
    format: "esm",
    write: false,
  });
  await import(
    "data:text/javascript;base64," +
      Buffer.from(res.outputFiles[0].text).toString("base64")
  ).catch((e) => {
    console.log(e.message);
    throw new Error(e.message);
  });
  await until(() => !$("#buy").disabled);
  assert.match($(".total").textContent, /480/);
  const theme = $("#theme");
  assert.equal(document.documentElement.dataset.theme, "estreia");
  assert.equal(theme.getAttribute("aria-checked"), "false");
  theme.click();
  assert.equal(document.documentElement.dataset.theme, "jade");
  assert.equal(theme.getAttribute("aria-checked"), "true");
  assert.equal(localStorage.getItem("viuticket.theme"), "jade");
  $("#depth").click();
  assert.equal($("#scene").hidden, false);
  assert.equal($("#overall").getAttribute("aria-pressed"), "true");
  $("#fromSeat").click();
  assert.equal(
    $("#scene canvas").getAttribute("aria-label"),
    "Vista da cadeira F10",
  );
  $("#prev").click();
  assert.equal(
    $("#scene canvas").getAttribute("aria-label"),
    "Vista da cadeira F11",
  );
  $("#overall").click();
  $("#centerView").click();
  theme.click();
  assert.equal(document.documentElement.dataset.theme, "estreia");
  assert.equal(localStorage.getItem("viuticket.theme"), "estreia");
  assert.equal($("#scene").hidden, false);
  assert.match($("#controls").textContent, /F11/);
  assert.match($(".total").textContent, /480/);
  $("#flat").click();
  $("[data-remove]").click();
  assert.match($(".total").textContent, /240/);
  $("select").value = ".5";
  $("select").dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.match($(".total").textContent, /120/);
  $("#buy").click();
  $("#confirm").click();
  if (online) {
    await until(() => $("#body h2").textContent === "Pedido simulado");
    assert.match($("#body").textContent, /Reserva até \d\d:\d\d:\d\d/);
    $("#close").click();
    $("#orders").click();
    await until(() => $("#body").textContent.includes("F11"));
    assert.match($("#body").textContent, /120/);
    assert.equal(localStorage.getItem("viuticketDemo"), null);
    $("#close").click();

    // Outra sessão reserva F10 enquanto ela ainda está no carrinho local.
    $('[data-i="109"]').dispatchEvent(
      new window.MouseEvent("click", { bubbles: true }),
    );
    assert.ok($('[data-remove="109"]'));
    const other = await mf.dispatchFetch("https://worker.test/api/orders", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + crypto.randomUUID(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        show: 0,
        items: [{ seat: 109, rate: 1 }],
      }),
    });
    assert.equal(other.status, 201);
    window.dispatchEvent(new window.Event("focus"));
    await until(() => !$('[data-i="109"]'));
    assert.equal($('[data-remove="109"]'), null);
    assert.ok($("#buy").disabled);
    assert.match($("#statusText").textContent, /Outra pessoa reservou F10/);
  } else assert.equal(JSON.parse(localStorage.viuticketDemo)[0].total, 120);
  assert.equal($('[data-i="110"]'), null);
  console.log(
    online
      ? "Interface com D1 e R2 verificada"
      : "Modo independente verificado",
  );
} finally {
  await mf?.dispose();
  await window.happyDOM.close();
}
