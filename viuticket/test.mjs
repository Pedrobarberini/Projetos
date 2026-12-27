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
  await until(() => $(".recommendation"));
  const sizeGroup = (n) => {
    $("#quantity").value = String(n);
    $("#quantity").dispatchEvent(new window.Event("change"));
  };
  const fillMember = (label, value) => {
    const field = $('[aria-label="' + label + '"]');
    field.value = value;
    field.dispatchEvent(new window.Event("input", { bubbles: true }));
  };
  assert.equal($("#zone").value, "-1");
  assert.equal($("#quantity").value, "1");
  assert.equal(document.querySelectorAll(".recommendation").length, 3);
  $("#suggestHeight").open = true;
  $("#heightCm").value = "1,55";
  $("#saveHeight").click();
  await until(
    () =>
      $(".recommendation") &&
      $("#heightSummary").textContent.includes("155 cm"),
  );
  $("#fullAudience").click();
  await until(
    () =>
      $(".recommendation") &&
      $("#searchInfo").textContent.includes("lotação máxima"),
  );
  const checkId = $(".rec-title strong").textContent;
  $("#previewSuggestion").click();
  await until(() => !$("dialog").open);
  checkCamera(checkId);
  assert.equal($("#audienceMode").value, "full");
  assert.equal($(".count").textContent, "0");
  $("#backToMap").click();
  $("#reset").click();
  $("#suggest").click();
  await until(() => $(".recommendation"));
  sizeGroup(2);
  assert.equal($('[aria-label="Altura da pessoa 1"]').value, "155");
  assert.equal($('[aria-label="Altura da pessoa 2"]').value, "");
  fillMember("Nome da pessoa 1", "Lia <b>");
  fillMember("Nome da pessoa 2", "Caio");
  fillMember("Altura da pessoa 1", "1,47");
  fillMember("Altura da pessoa 2", "241");
  assert.match($("#groupError").textContent, /90 a 240/);
  assert.ok($("#acceptSuggestion").disabled && $("#suggestActions").hidden);
  fillMember("Altura da pessoa 2", "188 cm");
  await until(() => !$("#acceptSuggestion").disabled);
  assert.equal(document.querySelectorAll("#assignments button").length, 2);
  assert.ok(!$("#assignments strong b"));
  assert.match($("#assignments").textContent, /Lia <b>/);
  assert.equal(localStorage.getItem("viuticket.guest.heightCm"), "155");
  const previewOption = document.querySelectorAll(".recommendation input")[1];
  previewOption.click();
  const previewRows = [...document.querySelectorAll("#assignments button")];
  const previewChecks = previewRows.map((row) => ({
    name: row.querySelector("strong").textContent,
    code: row.querySelector("b").textContent,
    cm: row.querySelector("small").textContent,
  }));
  assert.deepEqual(previewChecks.map((v) => v.cm).sort(), ["147 cm", "188 cm"]);
  previewRows[1].click();
  await until(() => !$("dialog").open);
  for (const j of [1, 0]) {
    if (!j) $("#next").click();
    checkCamera(previewChecks[j].code);
    assert.equal($("#heightLabel").textContent, previewChecks[j].cm);
    assert.ok($("#viewMember").textContent.includes(previewChecks[j].name));
    assert.equal($(".count").textContent, "0");
  }
  $("#chooseSeat").click();
  await until(() => $("dialog").open && !$("#acceptSuggestion").disabled);
  assert.ok(document.querySelectorAll(".recommendation input")[1].checked);
  assert.equal($('[aria-label="Altura da pessoa 2"]').value, "188 cm");
  sizeGroup(1);
  assert.ok($("#groupEditor").hidden);
  $("#close").click();
  $("#backToMap").click();
  $("#reset").click();
  $("#suggest").click();
  await until(() => $(".recommendation"));
  $("#fullAudience").click();
  $("#suggestHeight").open = true;
  $("#resetHeight").click();
  $("#zone").value = "1";
  $("#zone").dispatchEvent(new window.Event("change"));
  $("#quantity").value = "10";
  $("#quantity").dispatchEvent(new window.Event("change"));
  await until(() =>
    $("#bestMessage").textContent.includes("Não há lugares juntos"),
  );
  assert.ok($("#acceptSuggestion").disabled);
  $("#quantity").value = "2";
  $("#quantity").dispatchEvent(new window.Event("change"));
  await until(() => !$("#acceptSuggestion").disabled);
  fillMember("Altura da pessoa 1", "");
  fillMember("Altura da pessoa 2", "");
  await until(() => !$("#acceptSuggestion").disabled);
  assert.match($(".rec-title").textContent, /G10, G11/);
  $("#acceptSuggestion").click();
  await until(() => !$("dialog").open);
  assert.ok(!$("#buy").disabled);
  assert.match($(".total").textContent, /480/);
  assert.ok($('[data-remove="129"]') && $('[data-remove="130"]'));
  assert.match($(".item .assigned-member").textContent, /Lia <b>/);
  assert.match($('[data-remove="130"]').closest(".item").textContent, /Caio/);
  const theme = $("#theme");
  assert.equal(document.documentElement.dataset.theme, "estreia");
  assert.equal(theme.getAttribute("aria-checked"), "false");
  theme.click();
  assert.equal(document.documentElement.dataset.theme, "jade");
  assert.equal(theme.getAttribute("aria-checked"), "true");
  assert.equal(localStorage.getItem("viuticket.theme"), "jade");
  $("#depth").click();
  checkCamera("G10");
  $("#overall").click();
  assert.equal($("#overall").getAttribute("aria-pressed"), "true");
  $("#fromSeat").click();
  assert.equal(
    $("#scene canvas").getAttribute("aria-label"),
    "Vista da cadeira G10",
  );
  $("#prev").click();
  assert.equal(
    $("#scene canvas").getAttribute("aria-label"),
    "Vista da cadeira G11",
  );
  $("#overall").click();
  $("#centerView").click();
  theme.click();
  assert.equal(document.documentElement.dataset.theme, "estreia");
  assert.equal(localStorage.getItem("viuticket.theme"), "estreia");
  assert.equal($("#scene").hidden, false);
  assert.match($("#controls").textContent, /G11/);
  assert.match($(".total").textContent, /480/);
  $('.item [data-view="129"]').click();
  checkCamera("G10");
  $('.item [data-view="130"]').click();
  checkCamera("G11");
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
  checkCamera("G11");
  $("#backToMap").click();
  assert.equal($("aside select").value, ".5");
  $("#buy").click();
  assert.match($(".pass-seat").textContent, /Plateia A · G11/);
  assert.match($(".pass-seat").textContent, /Meia-entrada/);
  assert.match($(".pass-seat").textContent, /Caio/);
  assert.ok(!$(".pass-seat").textContent.includes("Lia"));
  $("#editOrder").click();
  assert.equal($("dialog").open, false);
  assert.equal($("aside select").value, ".5");
  $("#buy").click();
  $("#confirm").click();
  await until(() => $("#body h2").textContent === "Reserva confirmada");
  assert.match($(".proof").textContent, /G11 · Caio/);
  assert.ok(!localStorage.getItem("viuticketDemo")?.includes("Caio"));
  assert.match($(".proof").textContent, /Não vale para entrada/);
  if (online) {
    assert.match($("#body").textContent, /Reserva até \d\d:\d\d:\d\d/);
    assert.match($('[role="timer"]').textContent, /^(14:\d\d|15:00)$/);
    const code = $(".pass-stub b").textContent;
    assert.match(code, /VT-[A-F0-9]{8}/);
    $("#toOrders").click();
    await until(() => $("[data-proof]"));
    assert.match($("#body").textContent, /G11/);
    assert.match($("#body").textContent, /120/);
    assert.equal(localStorage.getItem("viuticketDemo"), null);
    $("[data-proof]").click();
    assert.equal($(".pass-stub b").textContent, code);
    assert.match($(".proof").textContent, /G11 · Caio/);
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

    // Uma sugestão ficou indisponível enquanto o diálogo estava aberto.
    $("#suggest").click();
    await until(() => $(".recommendation"));
    $("#zone").value = "2";
    $("#zone").dispatchEvent(new window.Event("change"));
    await until(() => !$("#acceptSuggestion").disabled);
    const previous = $(".rec-title strong").textContent;
    const match = /^([A-L])(\d+)$/.exec(previous);
    const seat = (match[1].charCodeAt(0) - 65) * 20 + Number(match[2]) - 1;
    const reserved = await mf.dispatchFetch("https://worker.test/api/orders", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + crypto.randomUUID(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        show: 0,
        items: [{ seat, rate: 1 }],
      }),
    });
    assert.equal(reserved.status, 201);
    $("#acceptSuggestion").click();
    await until(() =>
      $("#bestMessage")?.textContent.includes("ocupação mudou"),
    );
    assert.equal($(".count").textContent, "0");
    assert.notEqual($(".rec-title strong").textContent, previous);
    $("#close").click();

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
    assert.match($(".proof").textContent, /G11/);
    assert.equal($(".pass-status"), null);
  }
  assert.equal($('[data-i="130"]'), null);
  $("#back").click();
  assert.equal(window.location.pathname, "/eventos");
  assert.equal($("#agenda").hidden, false);
  assert.equal($("dialog").open, false);
  $('[href="/evento/festival-neon"]').click();
  $("#detail .show-action").click();
  await until(() => $("#status").hidden);
  assert.equal($("#bookingTitle").textContent, "Festival Neon");
  assert.equal($(".count").textContent, "0");
  assert.ok($('[data-i="130"]'));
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
