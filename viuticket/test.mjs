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
const window = new Window({ url: "https://localhost/" });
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
    loader: { ".svg": "dataurl", ".jpg": "dataurl" },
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
  assert.ok(!$("#agenda").hidden && $("#booking").hidden);
  $("#orders").click();
  await until(() => $("#findEvents"));
  $("#findEvents").click();
  assert.equal($("dialog").open, false);
  assert.equal(document.querySelectorAll(".show-card").length, 3);
  $("#nextShow").click();
  assert.match($("#featured").textContent, /Horizonte Acústico/);
  $("#previousShow").click();
  const query = (value) => {
    $("#eventSearch").value = value;
    $("#eventSearch").dispatchEvent(new window.Event("input"));
  };
  query("acustico");
  assert.equal(document.querySelectorAll(".show-card:not([hidden])").length, 1);
  $('[data-genre="3"]').click();
  assert.equal($("#noEvents").hidden, false);
  $("#clearSearch").click();
  assert.equal(document.querySelectorAll(".show-card:not([hidden])").length, 3);
  $('[href="/evento/horizonte-acustico"]').click();
  assert.equal($("#detailTitle").textContent, "Horizonte Acústico");
  assert.equal(window.location.pathname, "/evento/horizonte-acustico");
  $("#detail .catalog-back").click();
  assert.equal($("#agenda").hidden, false);
  assert.equal($("dialog").open, false);
  $("#featured .show-action").click();
  assert.equal($("#detailTitle").textContent, "Aurora Live Tour");
  assert.equal(document.querySelectorAll(".ticket-prices tbody tr").length, 3);
  assert.match($(".ticket-prices").textContent, /R\$ 80,00/);
  $("#detail .show-action").click();
  assert.equal(window.location.pathname, "/evento/aurora-live-tour/lugares");
  assert.equal($("#booking").hidden, false);
  await until(() => $("#status").hidden);
  assert.ok($("#buy").disabled);
  assert.equal($(".count").textContent, "0");
  assert.ok($("#seatBar").hidden);
  $("#depth").click();
  assert.equal($("#overall").getAttribute("aria-pressed"), "true");
  $("#flat").click();
  function findSeat(code) {
    $("#seatSearch").value = code;
    $("#locate").dispatchEvent(
      new window.Event("submit", { cancelable: true }),
    );
  }
  function checkCamera(code) {
    assert.equal($("#scene").hidden, false);
    assert.equal($("#fromSeat").getAttribute("aria-pressed"), "true");
    assert.equal(
      $("#scene canvas").getAttribute("aria-label"),
      "Vista da cadeira " + code,
    );
    assert.ok($("#viewSeat").textContent.includes(code));
    assert.equal(window.location.pathname, "/evento/aurora-live-tour/lugares");
  }
  findSeat("F10");
  assert.ok(!$("#seatBar").hidden);
  assert.match($("#seatName").textContent, /F10 · Plateia A/);
  $("#seeStage").click();
  checkCamera("F10");
  assert.equal($("#audienceMode").value, "occupied");
  assert.ok(!$("#simulation").hidden);
  $("#editHeight").click();
  $("#heightCm").value = "17";
  $("#saveHeight").click();
  assert.match($("#heightResult").textContent, /90 e 240/);
  $("#heightCm").value = "1,65";
  $("#saveHeight").click();
  assert.ok(!$("dialog").open);
  assert.equal($("#heightLabel").textContent, "165 cm");
  assert.equal(localStorage.getItem("viuticket.guest.heightCm"), "165");
  $("#profile").click();
  assert.equal($("#heightCm").value, "165");
  $("#resetHeight").click();
  assert.equal(localStorage.getItem("viuticket.guest.heightCm"), null);
  $("#close").click();
  checkCamera("F10");
  assert.equal($("#heightLabel").textContent, "Altura padrão");
  assert.equal($(".count").textContent, "0");
  assert.ok($("#buy").disabled);
  assert.match($("#chooseSeat").textContent, /Selecionar F10/);
  $("#chooseSeat").click();
  assert.equal($(".count").textContent, "1");
  $("#next").click();
  checkCamera("F11");
  assert.equal($(".count").textContent, "1");
  assert.match($(".preview").textContent, /F10/);
  $("#prev").click();
  checkCamera("F10");
  assert.match($("#chooseSeat").textContent, /Remover F10/);
  $("#chooseSeat").click();
  $("#backToMap").click();
  assert.equal($("#map").hidden, false);
  assert.equal($('[data-i="109"]').getAttribute("aria-pressed"), "false");
  assert.ok($("#buy").disabled);
  $("#reset").click();
  assert.ok($("#seatBar").hidden);
  $("#suggest").click();
  assert.match($("#suggestion").textContent, /F10, F11/);
  $("#quantity").value = "10";
  $("#quantity").dispatchEvent(new window.Event("change"));
  assert.ok($("#acceptSuggestion").disabled);
  $("#quantity").value = "2";
  $("#quantity").dispatchEvent(new window.Event("change"));
  $("#acceptSuggestion").click();
  assert.ok(!$("#buy").disabled);
  assert.match($(".total").textContent, /480/);
  const theme = $("#theme");
  assert.equal(document.documentElement.dataset.theme, "estreia");
  assert.equal(theme.getAttribute("aria-checked"), "false");
  theme.click();
  assert.equal(document.documentElement.dataset.theme, "jade");
  assert.equal(theme.getAttribute("aria-checked"), "true");
  assert.equal(localStorage.getItem("viuticket.theme"), "jade");
  $("#depth").click();
  checkCamera("F10");
  $("#overall").click();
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
  $('.item [data-view="109"]').click();
  checkCamera("F10");
  $('.item [data-view="110"]').click();
  checkCamera("F11");
  $("#flat").click();
  $("[data-remove]").click();
  assert.match($(".total").textContent, /240/);
  $("aside select").value = ".5";
  $("aside select").dispatchEvent(
    new window.Event("change", { bubbles: true }),
  );
  assert.match($(".total").textContent, /120/);
  findSeat("A1");
  $("#seeStage").click();
  checkCamera("A1");
  assert.ok(!$('[data-remove="0"]'));
  assert.match($(".total").textContent, /120/);
  $(".preview").click();
  checkCamera("F11");
  $("#backToMap").click();
  assert.equal($("aside select").value, ".5");
  $("#buy").click();
  assert.match($(".pass-seat").textContent, /Plateia A · F11/);
  assert.match($(".pass-seat").textContent, /Meia-entrada/);
  $("#editOrder").click();
  assert.equal($("dialog").open, false);
  assert.equal($("aside select").value, ".5");
  $("#buy").click();
  $("#confirm").click();
  await until(() => $("#body h2").textContent === "Reserva confirmada");
  assert.match($(".proof").textContent, /Não vale para entrada/);
  if (online) {
    assert.match($("#body").textContent, /Reserva até \d\d:\d\d:\d\d/);
    assert.match($('[role="timer"]').textContent, /^(14:\d\d|15:00)$/);
    const code = $(".pass-stub b").textContent;
    assert.match(code, /VT-[A-F0-9]{8}/);
    $("#toOrders").click();
    await until(() => $("[data-proof]"));
    assert.match($("#body").textContent, /F11/);
    assert.match($("#body").textContent, /120/);
    assert.equal(localStorage.getItem("viuticketDemo"), null);
    $("[data-proof]").click();
    assert.equal($(".pass-stub b").textContent, code);
    const now = Date.now;
    try {
      Date.now = () => now() + 16 * 60000;
      await until(() => $(".pass-status.expired"));
      assert.equal($('[role="timer"]'), null);
    } finally {
      Date.now = now;
    }
    $("#reopenMap").click();
    await until(() => $("#status").hidden);
    assert.equal($("dialog").open, false);

    // Outra sessão reserva F10 enquanto ela ainda está no carrinho local.
    $('[data-i="109"]').dispatchEvent(
      new window.MouseEvent("click", { bubbles: true }),
    );
    assert.ok($('[data-remove="109"]'));
    $("#seeStage").click();
    checkCamera("F10");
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
    await until(() => !document.querySelector('[data-remove="109"]'));
    checkCamera("F10");
    assert.ok($("#chooseSeat").disabled);
    assert.equal($("#chooseSeat").textContent, "Indisponível");
    $("#backToMap").click();
    assert.equal($('[data-i="109"]'), null);
    assert.ok($("#seatBar").hidden);
    assert.equal($('[data-remove="109"]'), null);
    assert.ok($("#buy").disabled);
    assert.match($("#statusText").textContent, /Outra pessoa reservou F10/);
    // Conflito entre a revisão e a confirmação. Preserve a poltrona livre.
    const choose = (i) =>
      $('[data-i="' + i + '"]').dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
    choose(0);
    choose(1);
    $("#buy").click();
    const rival = await mf.dispatchFetch("https://worker.test/api/orders", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + crypto.randomUUID(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        show: 0,
        items: [{ seat: 0, rate: 1 }],
      }),
    });
    assert.equal(rival.status, 201);
    $("#confirm").click();
    await until(() => $("#adjustOrder"));
    assert.match($("#body").textContent, /A1/);
    $("#adjustOrder").click();
    assert.ok($('[data-remove="1"]'));
    assert.equal($('[data-remove="0"]'), null);
  } else {
    assert.equal(JSON.parse(localStorage.viuticketDemo)[0].total, 120);
    $("#toOrders").click();
    $("[data-proof]").click();
    assert.match($(".proof").textContent, /F11/);
    assert.equal($(".pass-status"), null);
  }
  assert.equal($('[data-i="110"]'), null);
  $("#back").click();
  assert.equal(window.location.pathname, "/eventos");
  assert.equal($("#agenda").hidden, false);
  assert.equal($("dialog").open, false);
  $('[href="/evento/festival-neon"]').click();
  $("#detail .show-action").click();
  await until(() => $("#status").hidden);
  assert.equal($("#bookingTitle").textContent, "Festival Neon");
  assert.equal($(".count").textContent, "0");
  assert.ok($('[data-i="110"]'));
  $("#brand").click();
  assert.equal($("#agenda").hidden, false);
  console.log(
    online
      ? "Interface com D1 e R2 verificada"
      : "Modo independente verificado",
  );
} finally {
  await mf?.dispose();
  await window.happyDOM.close();
}
