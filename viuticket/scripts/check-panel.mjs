import { seatName } from "../functions/layout.js";
import { Window } from "happy-dom";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";

// Os tokens são reais do Auth Emulator. Apenas o pop-up do Google é substituído.
export async function checkPanel(origin, manager, customer, arena) {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8086");
  const originalFetch = globalThis.fetch;
  const $ = (s) => document.querySelector(s);
  async function wait(check) {
    for (let i = 0; i < 150; i++) {
      if (check()) return;
      await pause(40);
    }
    throw Error(
      "Estado esperado não atingido. " +
        [
          "#gateText",
          "#feedback",
          "#message",
          "#statusText",
          "#notice",
          "#planFileStatus",
          "#traceAlert",
        ]
          .map((s) => $(s)?.textContent)
          .join(" "),
    );
  }
  async function screen(file, path, token, check) {
    const win = new Window({ url: origin + path });
    const definitions = new Map();
    function install(k, value) {
      definitions.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
      Object.defineProperty(globalThis, k, { value, configurable: true });
    }
    try {
      for (const key of [
        "window",
        "document",
        "Image",
        "Element",
        "SVGElement",
        "localStorage",
        "Node",
        "HTMLElement",
      ])
        install(key, win[key]);
      install("sessionForTest", {
        uid: "test",
        email: "test@example.com",
        getIdToken: async () => token,
      });
      install("fetch", (url, opts) =>
        originalFetch(new URL(url, origin), opts),
      );
      if (file === "admin") {
        install("createImageBitmap", async (file) =>
          loadImage(Buffer.from(await file.arrayBuffer())),
        );
        const canvases = new WeakMap();
        win.HTMLCanvasElement.prototype.getContext = function (type) {
          if (type !== "2d") return null;
          let image = canvases.get(this);
          if (
            !image ||
            image.width !== this.width ||
            image.height !== this.height
          ) {
            image = createCanvas(this.width, this.height);
            canvases.set(this, image);
          }
          return image.getContext("2d");
        };
        win.HTMLCanvasElement.prototype.toDataURL = function (...args) {
          return canvases.get(this).toDataURL(...args);
        };
      }
      document.write(
        (await readFile(file + ".html", "utf8")).split(
          '<script type="module"',
        )[0],
      );
      const entry = file === "index" ? "main" : file;
      const code = (await readFile(entry + ".js", "utf8")).replace(
        /^import ['"].*$/gm,
        "",
      );
      const bundle = await build({
        stdin: { contents: code, resolveDir: process.cwd() },
        bundle: true,
        external: ["pdfjs-dist/*"],
        write: false,
        format: "esm",
        loader: { ".svg": "dataurl", ".jpg": "dataurl" },
        define: {
          "import.meta.env": JSON.stringify({
            VITE_API_URL: "/api",
            VITE_FIREBASE_AUTH: "emulator",
          }),
          FormData: "window.FormData",
        },
        plugins: [
          {
            name: "popup",
            setup(b) {
              b.onLoad({ filter: /[\\/]auth\.js$/ }, () => ({
                contents:
                  'export const startAuth=async()=>({current:()=>globalThis.sessionForTest,logo:""})',
              }));
            },
          },
        ],
      });
      await import(
        "data:text/javascript;base64," +
          Buffer.from(bundle.outputFiles[0].text).toString("base64") +
          "#" +
          entry +
          (token === manager) +
          encodeURIComponent(path)
      );
      await check();
    } finally {
      await win.happyDOM.close();
      for (const [key, def] of definitions)
        if (def) Object.defineProperty(globalThis, key, def);
        else delete globalThis[key];
    }
  }
  await screen("admin", "/admin", customer, async () => {
    await wait(() => $("#gateText").textContent.includes("não tem acesso"));
    assert.ok($("#workspace").hidden);
  });
  await screen("admin", "/admin", manager, async () => {
    await wait(() => !$("#workspace").hidden);
    $("#ordersTab").click();
    assert.ok($("#orders").textContent.includes("São Paulo & Jazz"));
    $("#eventsTab").click();
    $("#create").click();
    assert.ok($("#editor").open);
    $("#add").click();
    assert.equal(document.querySelectorAll(".zone").length, 4);
    $("#stagePosition").value = "center";
    $("#stagePosition").dispatchEvent(new window.Event("change"));
    assert.equal($(".zoneSide").hidden, false);
    $(".zoneRows").value = "400";
    $(".zoneColumns").value = "400";
    $(".zoneColumns").dispatchEvent(
      new window.Event("input", { bubbles: true }),
    );
    assert.equal($("#capacity").textContent, "160.240 lugares");
    assert.equal(
      document.querySelectorAll("#planDrawing [data-block]").length,
      4,
    );
    $('[data-step="1"]').click();
    assert.equal(document.querySelectorAll(".zoneRows")[1].value, "400");
    $("#dismiss").click();
    await pause(20);
    $('[data-edit="3"]').click();
    assert.equal($('[name="title"]').value, "Outro nome");
    $('[name="title"]').value = "Show de teste";
    $('[name="city"]').value = "Campinas, SP";
    const first = $(".zone");
    first.querySelector("input").value = "Pista central";
    first.querySelector('[type="number"]').value = "99.99";
    // O happy-dom considera até 65,00 inválido para step 0.01 por usar
    // módulo em ponto flutuante. Preserve as demais validações do formulário.
    for (const price of document.querySelectorAll('.zone input[type="number"]'))
      price.step = "any";
    assert.ok($("#eventForm").checkValidity());
    $("#publish").click();
    await wait(() => !$("#editor").open);
    assert.match($("#events").textContent, /Show de teste/);
    await pause(30);
    $('[data-edit="5"]').click();
    $("#stageOffset").value = "25";
    $("#stagePosition").value = "center";
    const input = $("#planFile");
    const sample = createCanvas(800, 600);
    const ctx = sample.getContext("2d");
    ctx.strokeRect(200, 20, 400, 80);
    ctx.strokeRect(90, 120, 610, 200);
    ctx.strokeRect(40, 350, 720, 220);
    const file = new window.File([sample.toBuffer("image/png")], "mapa.png", {
      type: "image/png",
    });
    Object.defineProperty(input, "files", { value: [file] });
    await input.onchange();
    assert.equal($("#planFileStatus").textContent, "");
    assert.ok(!$("#traceTools").hidden);
    $("#sheetZoom").value = "175";
    $("#sheetZoom").dispatchEvent(new window.Event("input"));
    $("#panSheet").click();
    assert.ok($("#marks").classList.contains("panning"));
    $("#panSheet").click();
    const svg = $("#marks");
    svg.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 800,
      height: 600,
    });
    svg.setPointerCapture = () => {};
    function mark(x, y, x2, y2, target = svg) {
      const e = { pointerId: 1, clientX: x, clientY: y, button: 0, target };
      svg.onpointerdown(e);
      svg.onpointerup({ ...e, clientX: x2, clientY: y2 });
    }
    mark(200, 20, 600, 100);
    $('[data-part="0"]').click();
    $("#changeFront").click();
    $("#undoMark").click();
    $('[data-part="1"]').click();
    mark(90, 120, 90, 120);
    mark(700, 320, 700, 320);
    assert.ok(!$("#traceAlert").hidden);
    mark(40, 350, 760, 570);
    assert.ok(!$("#preview3d").hidden);
    $("#undoMark").click();
    assert.ok(!$("#traceAlert").hidden);
    mark(40, 350, 760, 570);
    mark(40, 350, 80, 360, $('[data-corner="0"]'));
    $("#elevation").value = "2";
    $("#elevation").dispatchEvent(new window.Event("input"));
    $("#addWall").click();
    mark(8, 335, 8, 335);
    mark(792, 335, 792, 335);
    $("#objectHeight").value = "6";
    $("#objectHeight").dispatchEvent(new window.Event("input"));
    $("#addPillar").click();
    mark(395, 111, 395, 111);
    mark(395, 111, 400, 111, $('[data-structure="1"]'));
    $("#deleteStructure").click();
    assert.equal(
      document.querySelectorAll("#marks [data-structure]").length,
      1,
    );
    $("#undoMark").click();
    assert.equal(
      document.querySelectorAll("#marks [data-structure]").length,
      2,
    );
    $("#stopStructure").click();
    $("#deckHeight").value = "1.5";
    $("#deckHeight").dispatchEvent(new window.Event("input"));
    await wait(() => $("#sightList button"));
    assert.match($("#sightCount").textContent, /Total · 120/);
    $("#sightFilter").value = "1";
    $("#sightFilter").dispatchEvent(new window.Event("change"));
    $("#nextRisk").click();
    assert.match(
      $("#sightResult").textContent,
      /parcialmente obstruída.*Pilar 2/,
    );
    $("#inspectCode").value = "L20";
    $("#inspectSeat").click();
    assert.match(
      $("#sightResult").textContent,
      /L20.*Visão obstruída.*Parede 1/,
    );
    assert.equal($("#viewFrom").value, "-2");
    $("#see2d").click();
    assert.ok(!$("#planDrawing").hidden && $("#planDrawing polygon"));
    Object.defineProperties($("#model"), {
      clientWidth: { value: 240 },
      clientHeight: { value: 140 },
    });
    $("#see3d").click();
    assert.ok(!$("#preview3d").hidden);
    await wait(() => $("#model").width === 240);
    assert.ok($("#model").toDataURL().length > 1000);
    for (const input of document.querySelectorAll(
      ".zonePrice,#elevation,#deckHeight",
    ))
      input.step = "any";
    assert.ok($("#eventForm").checkValidity());
    $("#publish").click();
    await wait(() => !$("#editor").open);
    await pause(30);
    $('[data-edit="5"]').click();
    await wait(() => $("#underlay").src.startsWith("blob:"));
    assert.equal(document.querySelectorAll("#marks polygon").length, 3);
    assert.equal(
      document.querySelectorAll("#marks [data-structure]").length,
      2,
    );
    assert.ok(!$("#preview3d").hidden);
    $("#dismiss").click();
  });
  await screen(
    "index",
    "/evento/teatro-com-planta-5/lugares",
    customer,
    async () => {
      await wait(
        () =>
          !$("#orders").disabled &&
          !$("#booking").hidden &&
          $("#status").hidden,
      );
      assert.match($("#bookingTitle").textContent, /Teatro com planta/);
      $("#suggest").click();
      await wait(() => $(".recommendation"));
      // O pilar fica junto ao palco em toda a Pista. A parede alta bloqueia
      // o setor Superior por completo, então a Pista deve vir primeiro.
      assert.match(
        $(".recommendation").textContent,
        /Pista.*\s+Visão parcial · Pilar 2/,
      );
      $("#zone").value = "1";
      $("#zone").dispatchEvent(new window.Event("change"));
      await wait(() => $(".recommendation"));
      assert.match($("#bestMessage").textContent, /obstrução/);
      assert.match($(".recommendation").textContent, /Parede 1/);
      assert.ok(!$("#acceptSuggestion").disabled);
      $("#close").click();
      assert.ok($("#plot polygon"));
      assert.equal($("#plot image"), null);
      $("#seatSearch").value = "L20";
      $("#locate").dispatchEvent(
        new window.Event("submit", { cancelable: true }),
      );
      assert.match(
        $('[data-i="239"]').getAttribute("aria-label"),
        /L20.*Visão obstruída/,
      );
      assert.match($("#mapTip").textContent, /Superior.*Visão obstruída/);
      assert.ok($('#plot [data-sight="2"]'));
      // O empacotamento de teste remove os imports de CSS. Restaure a paleta
      // usada pela câmera do cliente e confira a renderização sem WebGL.
      const style = document.createElement("style");
      style.textContent = await readFile("style.css", "utf8");
      document.head.appendChild(style);
      const canvas = $("#scene canvas");
      const pixels = createCanvas(350, 318);
      Object.defineProperties(canvas, {
        clientWidth: { get: () => ($("#scene").hidden ? 0 : pixels.width) },
        clientHeight: { value: pixels.height },
        getContext: { value: () => pixels.getContext("2d") },
      });
      $("#seeStage").click();
      assert.match(canvas.getAttribute("aria-label"), /L20/);
      assert.equal($("#viewWarning").hidden, false);
      assert.match($("#viewWarning").textContent, /Visão obstruída/);
      assert.ok($("#buy").disabled);
      assert.ok(!$("#chooseSeat").disabled);
      assert.equal(canvas.width, pixels.width);
      assert.equal(
        pixels.getContext("2d").getImageData(175, 159, 1, 1).data[3],
        255,
      );
      const fromL20 = pixels.toBuffer("image/png");
      const mode = (value) => {
        $("#audienceMode").value = value;
        $("#audienceMode").dispatchEvent(new window.Event("change"));
      };
      assert.equal($("#audienceMode").value, "occupied");
      mode("full");
      const crowded = pixels.toBuffer("image/png");
      assert.ok(!crowded.equals(fromL20));
      assert.ok($("#audienceStatus").textContent);
      $("#profile").click();
      await wait(() => !$("#heightCm").disabled);
      $("#heightCm").value = "150";
      $("#saveHeight").click();
      await wait(() => $("#heightLabel").textContent === "150 cm");
      assert.ok(!pixels.toBuffer("image/png").equals(crowded));
      assert.equal(localStorage.getItem("viuticket.guest.heightCm"), null);
      $("#close").click();
      $("#editHeight").click();
      assert.equal($("#heightCm").value, "150");
      $("#resetHeight").click();
      await wait(() => !$("dialog").open);
      assert.ok(pixels.toBuffer("image/png").equals(crowded));
      mode("none");
      assert.ok(pixels.toBuffer("image/png").equals(fromL20));
      assert.match($("#audienceStatus").textContent, /oculto/);
      mode("occupied");
      assert.equal($(".count").textContent, "0");
      $("#prev").click();
      assert.match(canvas.getAttribute("aria-label"), /L19/);
      assert.ok(!pixels.toBuffer("image/png").equals(fromL20));
      $("#backToMap").click();
      $('[data-i="238"]').dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      assert.match($("aside").textContent, /Visão obstruída/);
      $('.item [data-view="238"]').click();
      assert.match(canvas.getAttribute("aria-label"), /L19/);
      assert.ok(!$("#viewWarning").hidden);
      $("#buy").click();
      assert.match($(".pass-seat").textContent, /Visão obstruída/);
      $("#confirm").click();
      await wait(() => $(".proof"));
      assert.match($(".proof").textContent, /L19.*Visão obstruída/);
      $("#close").click();
      $("#suggest").click();
      await wait(() => $(".recommendation"));
      $("#quantity").value = "2";
      $("#quantity").dispatchEvent(new window.Event("change"));
      for (const [field, value] of [
        ["Nome da pessoa 1", "Dani"],
        ["Altura da pessoa 1", "1,48"],
        ["Nome da pessoa 2", "Gui"],
        ["Altura da pessoa 2", "189"],
      ]) {
        const input = $('[aria-label="' + field + '"]');
        input.value = value;
        input.dispatchEvent(new window.Event("input"));
      }
      await wait(() => !$("#acceptSuggestion").disabled);
      assert.equal(document.querySelectorAll("#assignments button").length, 2);
      assert.match($("#assignments").textContent, /Pilar 2/);
      $("#acceptSuggestion").click();
      await wait(() => !$("dialog").open);
      const members = [...document.querySelectorAll(".item .assigned-member")];
      assert.deepEqual(members.map((el) => el.textContent).sort(), [
        "Dani · 148 cm",
        "Gui · 189 cm",
      ]);
      $(".item [data-view]").click();
      for (const [j, el] of members.entries()) {
        if (j) $("#next").click();
        const [name, height] = el.textContent.split(" · ");
        assert.equal($("#heightLabel").textContent, height);
        assert.ok($("#viewMember").textContent.startsWith(name));
        assert.ok(!$("#viewWarning").hidden);
      }
      $("#profile").click();
      assert.equal($("#heightCm").value, "");
      $("#close").click();
      $("#buy").click();
      assert.match($(".pass").textContent, /Gui · 189 cm/);
      $("#confirm").click();
      await wait(() => $(".proof"));
      assert.match($(".proof").textContent, /Dani/);
      assert.match($(".proof").textContent, /Gui/);
      assert.ok(!$(".proof").textContent.includes("189 cm"));
    },
  );
  await screen("index", "/eventos", customer, async () => {
    await wait(() => !$("#orders").disabled && $(".show-card"));
    const card = [...document.querySelectorAll(".show-card")].find((el) =>
      el.textContent.includes("Show de teste"),
    );
    assert.match(card.textContent, /Campinas, SP/);
    card.click();
    assert.match($(".ticket-prices").textContent, /Pista central/);
    $("#detail .show-action").click();
    await wait(() => $("#status").hidden);
    $('[data-i="1"]').dispatchEvent(
      new window.MouseEvent("click", { bubbles: true }),
    );
    assert.match($("aside").textContent, /Pista central/);
    $("aside select").value = ".5";
    $("aside select").dispatchEvent(
      new window.Event("change", { bubbles: true }),
    );
    $("#buy").click();
    assert.match($(".pass-total").textContent, /50,00/);
    $("#confirm").click();
    await wait(() => $(".proof"));
    assert.match($(".proof").textContent, /50,00/);
    assert.match($(".proof").textContent, /Pista central/);
  });
  await screen(
    "index",
    "/evento/" + arena.slug + "/lugares",
    customer,
    async () => {
      await wait(
        () =>
          !$("#orders").disabled &&
          !$("#booking").hidden &&
          $("#status").hidden,
      );
      assert.equal(document.querySelectorAll("#plot circle").length, 0);
      assert.equal(document.querySelectorAll("#plot [data-block]").length, 4);
      $("#suggest").click();
      await wait(() => $(".recommendation"));
      assert.equal(document.querySelectorAll(".recommendation").length, 3);
      assert.match($("#searchInfo").textContent, /público próximo/);
      $("#close").click();
      $("#sectorPicker").value = "2";
      $("#sectorPicker").dispatchEvent(new window.Event("change"));
      assert.ok($("#plot .seat"));
      $("#reset").click();
      const search = (code) => {
        $("#seatSearch").value = code;
        $("#locate").dispatchEvent(
          new window.Event("submit", { cancelable: true }),
        );
      };
      search("Z900");
      assert.match($("#mapTip").textContent, /inexistente/);
      search(seatName(arena, 120123));
      assert.match($("#mapTip").textContent, /Indisponível/);
      assert.ok($("#seatBar").hidden);
      const code = seatName(arena, 159999);
      search(code);
      assert.ok(document.querySelectorAll("#plot circle").length < 500);
      const last = $('[data-i="159999"]');
      assert.equal(last.getAttribute("aria-label"), code);
      last.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      $("#seeStage").click();
      assert.equal(
        $("#scene canvas").getAttribute("aria-label"),
        "Vista da cadeira " + code,
      );
      $("#backToMap").click();
      assert.equal($('[data-i="159999"]').getAttribute("aria-pressed"), "true");
      $("#buy").click();
      assert.ok(
        $(".pass-seat").textContent.includes("Arquibancada 4 · " + code),
      );
      $("#confirm").click();
      await wait(() => $(".proof"));
      assert.ok($(".proof").textContent.includes(code));
      assert.match($(".proof").textContent, /40,00/);
    },
  );
  console.log(
    "Painel restrito, editor de setores, agenda dinâmica e comprovante validados.",
  );
}
