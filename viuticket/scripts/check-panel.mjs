import { Window } from "happy-dom";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";

// Os tokens são reais do Auth Emulator. Apenas o pop-up do Google é substituído.
export async function checkPanel(origin, manager, customer) {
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
        ["#gateText", "#feedback", "#message", "#statusText", "#notice"]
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
          (token === manager)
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
  });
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
  console.log(
    "Painel restrito, editor de setores, agenda dinâmica e comprovante validados.",
  );
}
