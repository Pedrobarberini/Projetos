import "@fontsource-variable/manrope";
import "./style.css";
import {
  createIcons,
  Ticket,
  Sun,
  Moon,
  CircleHelp,
  ArrowLeft,
  CalendarDays,
  MapPin,
  Grid2x2,
  Box,
  Maximize,
  Trash2,
  ArrowRight,
  Eye,
  Clock,
} from "lucide";
import { PerspectiveCamera, Vector3 } from "three";
const $ = (s) => document.querySelector(s),
  icon = (n) => '<i data-lucide="' + n + '"></i>',
  icons = () =>
    createIcons({
      icons: {
        Ticket,
        Sun,
        Moon,
        CircleHelp,
        ArrowLeft,
        CalendarDays,
        MapPin,
        Grid2x2,
        Box,
        Maximize,
        Trash2,
        ArrowRight,
        Eye,
        Clock,
      },
    });
import {
  shows,
  dates,
  prices,
  blocked,
  seats as demoSeats,
  maxSeats,
  holdMinutes,
} from "./functions/catalog.js";
import {
  api,
  layout,
  inventory,
  historyForSession,
  reserve,
} from "./client.js";
const themeToggle = $("#theme");
const root = document.documentElement;

function applyTheme(theme) {
  const light = theme === "jade";
  root.dataset.theme = light ? "jade" : "estreia";
  themeToggle.setAttribute("aria-checked", String(light));
  themeToggle.title = light
    ? "Ativar tema escuro (Estreia)"
    : "Ativar tema claro (Jade)";
  $('meta[name="theme-color"]').content = light ? "#F6F4EB" : "#0C1120";
}
applyTheme(root.dataset.theme);
themeToggle.onclick = () => {
  applyTheme(root.dataset.theme === "jade" ? "estreia" : "jade");
  try {
    localStorage.setItem("viuticket.theme", root.dataset.theme);
  } catch {
    // Nesta sessão, a escolha fica apenas na página.
  }
};
window.addEventListener("storage", (event) => {
  if (event.key === "viuticket.theme" || event.key === null)
    applyTheme(event.newValue);
});

function readLocalOrders() {
  try {
    const orders = JSON.parse(
      localStorage.getItem("viuticketDemo") ||
        localStorage.getItem("vibra") ||
        "[]",
    );
    return Array.isArray(orders) ? orders : [];
  } catch {
    return [];
  }
}

const colors = [
  "var(--premium)",
  "var(--plateia-a)",
  "var(--plateia-b)",
  "var(--accent)",
  "var(--off)",
];
const labels = [
  "Premium",
  "Plateia A",
  "Plateia B",
  "Selecionado",
  "Indisponível",
];
let seats = demoSeats,
  holds = [],
  ready = !api,
  pending = false;
let show = 0,
  cart = new Map([
    [109, 1],
    [110, 1],
  ]),
  historyList = api ? [] : readLocalOrders(),
  view = false,
  focus = 109,
  angle = 0,
  scale = 1,
  dx = 0,
  dy = 0;
const money = (n) =>
    n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }),
  cost = (i) => prices[seats[i].zone] * cart.get(i),
  total = () => [...cart.keys()].reduce((n, i) => n + cost(i), 0);
const unavailable = (i) =>
  blocked(show, i) ||
  (api
    ? holds.some((h) => h.show === show && h.seat === i)
    : historyList.some((o) => o.show === show && o.ids.includes(i)));
function cleanCart() {
  for (let i of cart.keys()) if (unavailable(i)) cart.delete(i);
  if (unavailable(focus)) focus = seats.find((s) => !unavailable(s.i))?.i ?? 0;
}
cleanCart();
function render() {
  $("h1").textContent = shows[show];
  $("#meta").innerHTML =
    "<span>" +
    icon("calendar-days") +
    "Sáb, " +
    dates[show] +
    "</span><span>" +
    icon("clock") +
    "21h00</span><span>" +
    icon("map-pin") +
    "Aurora Hall • São Paulo, SP</span>";
  $("#map").hidden = view;
  $("#scene").hidden = !view;
  $("#flat").className = view ? "" : "active";
  $("#depth").className = view ? "active" : "";
  $("#plot").innerHTML =
    `<svg viewBox="0 0 800 478"><defs><linearGradient id="light" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".18"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs><path d="M185 54 Q400 6 615 54 L655 99 H145Z" fill="url(#light)"/><path d="M185 54 Q400 6 615 54" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" fill="none" style="filter:drop-shadow(0 0 7px var(--accent))"/><g fill="var(--muted)" font-size="13" font-weight="700" text-anchor="middle"><text x="400" y="62" letter-spacing="5">PALCO</text>` +
    seats
      .map(({ i, id, x, y, zone, r }) => {
        let X = 400 + x * 28,
          Y = 112 + y * 27,
          selected = cart.has(i),
          off = unavailable(i);
        return (
          (i % 20
            ? ""
            : `<text x="64" y="${Y + 5}">${id[0]}</text><text x="736" y="${Y + 5}">${id[0]}</text>`) +
          `<g transform="translate(${X} ${Y})"><circle r="10" fill="${colors[off ? 4 : selected ? 3 : zone]}" ${off ? "" : `role="button" tabindex="0" aria-label="${id}" aria-pressed="${selected}" class="seat" data-i="${i}"`}><title>${id} · ${off ? "Indisponível" : money(prices[zone])}</title></circle>${selected ? '<path d="M-5 0l3 3 7-7" pointer-events="none" stroke="var(--base)" stroke-width="2.5" fill="none"/>' : ""}</g>`
        );
      })
      .join("") +
    "</g></svg>";
  $("footer").innerHTML = labels
    .map(
      (l, i) =>
        `<span><b class="dot" style="background:${colors[i]}"></b>${l}</span>`,
    )
    .join("");
  if (cart.size && !cart.has(focus)) focus = [...cart.keys()][0];
  $("#controls").innerHTML =
    '<button id="prev">❮</button><span>Vista de ' +
    seats[focus].id +
    '</span><button id="next">❯</button>';
  for (let dir of [-1, 1])
    $(dir < 0 ? "#prev" : "#next").onclick = () => {
      let a =
        cart.size > 0
          ? [...cart.keys()]
          : seats.filter((s) => !unavailable(s.i)).map((s) => s.i);
      if (!a.length) return;
      focus = a[(a.indexOf(focus) + dir + a.length) % a.length];
      angle = 0;
      render();
    };
  $("aside").innerHTML =
    `<div class="row"><h2>Seu pedido</h2><strong class="count">${cart.size}</strong></div><button class="preview"><canvas></canvas><span>${icon("eye")} Vista 3D • ${seats[focus].id}</span></button>` +
    ([...cart.keys()]
      .map(
        (i) =>
          `<div class="item"><div class="row"><span><b class="dot" style="background:${colors[seats[i].zone]}"></b><strong>${labels[seats[i].zone]} · ${seats[i].id}</strong></span><button aria-label="Remover ${seats[i].id}" data-remove="${i}">${icon("trash-2")}</button></div><div class="row"><select aria-label="Tipo ${seats[i].id}" data-price="${i}"><option value="1">Inteira</option><option value=".5" ${cart.get(i) == 0.5 ? "selected" : ""}>Meia-entrada</option></select><strong>${money(cost(i))}</strong></div></div>`,
      )
      .join("") || "<p>Selecione uma cadeira no mapa para começar.</p>") +
    `<div class="row total"><b>Total</b><strong>${money(total())}</strong></div><button class="cta" id="buy" ${cart.size && ready && !pending ? "" : "disabled"}>Continuar ${icon("arrow-right")}</button>`;
  $(".preview").onclick = () => {
    view = true;
    render();
    $("article").scrollIntoView({ block: "nearest" });
  };
  $("#buy").onclick = checkout;
  icons();
  draw();
}
function toggle(i) {
  if (unavailable(i) || pending || !ready) return;
  if (api && !cart.has(i) && cart.size >= maxSeats)
    return modal(
      "Limite por pedido",
      "<p>Selecione até " + maxSeats + " lugares por vez.</p>",
    );
  if (cart.has(i)) cart.delete(i);
  else {
    cart.set(i, 1);
    focus = i;
  }
  angle = 0;
  render();
}
document.onclick = (e) => {
  let d = e.target.closest("[data-i],[data-remove]")?.dataset;
  if (d) toggle(+(d.i ?? d.remove));
};
document.onkeydown = (e) => {
  if (e.target.matches(".seat") && ["Enter", " "].includes(e.key)) {
    e.preventDefault();
    toggle(+e.target.dataset.i);
    $('[data-i="' + e.target.dataset.i + '"]').focus();
  }
};
$("aside").onchange = (e) => {
  cart.set(+e.target.dataset.price, +e.target.value);
  render();
};
$("#flat").onclick = () => {
  view = false;
  render();
};
$("#depth").onclick = () => {
  view = true;
  render();
};
function transform() {
  let m = $("#map");
  dx = Math.max(-1, Math.min(1, dx / (m.clientWidth || 1))) * m.clientWidth;
  dy = Math.max(-1, Math.min(1, dy / (m.clientHeight || 1))) * m.clientHeight;
  $("#plot").style.transform =
    "translate(" + dx + "px," + dy + "px) scale(" + scale + ")";
}
$("#plus").onclick = () => {
  scale = Math.min(3, scale + 0.5);
  transform();
};
$("#reset").onclick = () => {
  dx = dy = 0;
  scale = 1;
  transform();
};
$("#minus").onclick = () => {
  if (scale <= 1.5) $("#reset").click();
  else {
    scale -= 0.5;
    transform();
  }
};
for (let el of [$("#scene"), $("#map")])
  el.onpointerdown = (e) => {
    if (e.target.closest("button") || (!view && scale === 1)) return;
    let x = e.clientX,
      y = e.clientY;
    el.onpointermove = (a) => {
      if (!a.buttons) return;
      el.setPointerCapture(a.pointerId);
      if (view) {
        angle = Math.max(-1, Math.min(1, angle + (a.clientX - x) * 0.005));
        draw();
      } else {
        dx += a.clientX - x;
        dy += a.clientY - y;
        transform();
      }
      x = a.clientX;
      y = a.clientY;
    };
    el.onpointerup = () => (el.onpointermove = null);
  };
function modal(title, html) {
  $("#body").innerHTML = "<h2>" + title + "</h2>" + html;
  $("dialog").showModal();
}
$("#close").onclick = () => $("dialog").close();
$("#brand").onclick =
  $("#events").onclick =
  $("#back").onclick =
    () => {
      modal(
        "Eventos em São Paulo",
        '<input placeholder="Buscar evento" type="search">' +
          shows
            .map(
              (s, i) =>
                `<button class="choice" data-show="${i}">${s}<small>${dates[i]}</small></button>`,
            )
            .join(""),
      );
      $("input").oninput = (e) =>
        document
          .querySelectorAll(".choice")
          .forEach(
            (b) =>
              (b.style.display = b.textContent
                .toLowerCase()
                .includes(e.target.value.toLowerCase())
                ? "flex"
                : "none"),
          );
      document.querySelectorAll(".choice").forEach(
        (b) =>
          (b.onclick = () => {
            if (show != b.dataset.show) {
              show = +b.dataset.show;
              cart.clear();
              focus = seats.find((s) => !unavailable(s.i))?.i ?? 0;
              view = false;
              angle = 0;
              $("#reset").click();
              render();
            }
            $("dialog").close();
          }),
      );
    };
$("#help").onclick = () =>
  modal(
    "Como escolher",
    "<p>Toque nas cadeiras coloridas para selecionar ou remover. Use + e arraste o mapa para aproximar. Em Visão 3D, arraste para olhar ao redor e use as setas para comparar lugares.</p><p>Mapa fictício e vista estimada. A meia-entrada custa 50% do valor.</p>",
  );
$("#profile").onclick = () =>
  modal(
    "Visitante",
    api
      ? "<p>Perfil de demonstração. Os pedidos ficam vinculados à sessão deste navegador. A limpeza dos dados do site remove o acesso ao histórico.</p>"
      : "<p>Perfil de demonstração. Os pedidos ficam salvos neste navegador.</p>",
  );
const summary = (o) =>
  '<div class="item"><strong>' +
  shows[o.show] +
  "</strong><p>" +
  dates[o.show] +
  " • 21h00 • Aurora Hall<br>" +
  o.ids.map((i) => seats[i].id).join(", ") +
  " • " +
  money(o.total) +
  "</p></div>";
$("#orders").onclick = async () => {
  if (api) {
    modal("Meus ingressos", "<p>Consultando pedidos…</p>");
    const heading = $("#body h2");
    try {
      historyList = await historyForSession();
    } catch {
      if (heading === $("#body h2"))
        heading.nextElementSibling.textContent =
          "Falha ao consultar pedidos. Tente novamente.";
      return;
    }
    if (!heading.isConnected || !$("dialog").open) return;
  }
  modal(
    "Meus ingressos",
    "<p>Demonstração • Sem validade para entrada</p>" +
      (historyList.map(summary).join("") || "Nenhum pedido ainda."),
  );
};
function checkout() {
  if (!ready || pending || !cart.size) return;
  const order = { show, ids: [...cart.keys()], total: total() };
  const payload = api
    ? {
        id: crypto.randomUUID(),
        show,
        items: [...cart].map(([seat, rate]) => ({ seat, rate })),
      }
    : null;
  modal(
    "Revisar pedido",
    summary(order) +
      "<p>Compra simulada. Nenhum valor será cobrado." +
      (api
        ? " Os lugares ficam ocupados por " + holdMinutes + " minutos."
        : "") +
      "</p>" +
      '<p id="notice" role="alert"></p><button class="cta" id="confirm">Confirmar simulação</button>',
  );
  const dialog = $("dialog"),
    confirm = $("#confirm");
  confirm.onclick = async () => {
    if (pending) return;
    let receipt = order;
    if (api) {
      pending = true;
      confirm.disabled = $("#close").disabled = true;
      dialog.oncancel = (e) => e.preventDefault();
      confirm.textContent = "Confirmando…";
      try {
        receipt = await reserve(payload);
        holds.push(
          ...receipt.ids.map((seat) => ({ show: receipt.show, seat })),
        );
      } catch (err) {
        if (err.status === 409) {
          await refresh();
          modal(
            "Lugar indisponível",
            "<p>Outra pessoa ocupou uma das cadeiras. Confira o mapa e ajuste o pedido.</p>",
          );
        } else {
          $("#notice").textContent =
            "Não foi possível confirmar. Consulte Meus ingressos ou tente novamente.";
          confirm.textContent = "Tentar novamente";
        }
        return;
      } finally {
        pending = false;
        confirm.disabled = $("#close").disabled = false;
        dialog.oncancel = null;
        render();
      }
    }
    historyList.unshift(receipt);
    let saved = true;
    if (!api) {
      try {
        localStorage.setItem("viuticketDemo", JSON.stringify(historyList));
      } catch {
        saved = false;
      }
    }
    cart.clear();
    view = false;
    focus = seats.find((s) => !unavailable(s.i))?.i ?? 0;
    render();
    modal(
      "Pedido simulado",
      summary(receipt) +
        (saved
          ? "<p>Salvo em Meus ingressos. Sem validade para entrada.</p>"
          : "<p>Disponível apenas nesta página. Sem validade para entrada.</p>"),
    );
  };
}
let refreshing = false;
async function refresh(initial = false) {
  if (refreshing) return;
  refreshing = true;
  try {
    const [status, map] = await Promise.all([
      inventory(),
      initial ? layout() : seats,
    ]);
    holds = status;
    seats = map;
    cleanCart();
    ready = true;
    $("#status").hidden = true;
  } catch {
    ready = false;
    $("#status").hidden = false;
    $("#statusText").textContent = "Não foi possível atualizar a bilheteria.";
    $("#retry").hidden = false;
  } finally {
    refreshing = false;
    render();
  }
}
const photo = new Image();
photo.onload = () => draw();
if (api) {
  photo.crossOrigin = "anonymous";
  photo.onerror = () => {
    photo.onerror = null;
    photo.src = new URL("./show.jpg", import.meta.url);
  };
  photo.onload = () => {
    $(".photo").style.backgroundImage = 'url("' + photo.src + '")';
    draw();
  };
  photo.src = api + "/stage";
} else photo.src = new URL("./show.jpg", import.meta.url);
function draw() {
  const seat = seats[focus];
  for (const canvas of document.querySelectorAll("canvas")) {
    if (!canvas.clientWidth) continue;
    const w = (canvas.width = canvas.clientWidth * 2),
      h = (canvas.height = canvas.clientHeight * 2),
      ctx = canvas.getContext("2d");
    const camera = new PerspectiveCamera(48, w / h, 0.01, 100);
    camera.position.set(seat.x * 0.71, 1.25 + seat.r * 0.22, 6 + seat.y);
    camera.lookAt(0, 2, 0);
    camera.rotateY(angle);
    camera.updateMatrixWorld();
    function point(x, y, z) {
      const p = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
      if (p.z >= -0.1) return null;
      p.applyMatrix4(camera.projectionMatrix);
      return [((1 + p.x) * w) / 2, ((1 - p.y) * h) / 2];
    }
    function face(x, y, z, width, height, color) {
      let pts = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([a, b]) => point(x + (a - 0.5) * width, y + height * b, z));
      if (pts.includes(null)) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let p of pts) ctx.lineTo(...p);
      ctx.closePath();
      ctx.fill();
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#090817");
    g.addColorStop(0.48, "#59399a");
    g.addColorStop(1, "#080914");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    face(0, 0, 0, 16, 6, "#080812");
    if (photo.naturalWidth) {
      ctx.filter = "hue-rotate(240deg) saturate(1.65)";
      for (let j = 0; j < 400; j++) {
        let p = point(-6 + j * 0.03, 5.6, 0.1),
          q = point(-6 + (j + 1) * 0.03, 1, 0.1);
        if (p && q)
          ctx.drawImage(
            photo,
            j * 4,
            185,
            4,
            600,
            p[0],
            p[1],
            q[0] - p[0] + 1,
            q[1] - p[1],
          );
      }
      ctx.filter = "none";
    }
    for (let i = -7; i <= 7; i++) {
      face(i, 5.75, 0.2, 0.24, 0.12, "#f0dcff");
      face(i, 0.7, 0.2, 0.9, 0.045, "#df89ff");
    }
    for (let s of seats) {
      if (s.r >= seat.r) continue;
      let x = s.x * 0.71,
        z = 6 + s.y,
        y = s.r * 0.22;
      face(x, y, z, 0.65, 1.02, "#100e22");
      face(x, y + 0.32, z + 0.04, 0.57, 0.65, "#302449");
      face(x, y + 0.94, z + 0.05, 0.56, 0.035, "#a481ed");
    }
  }
}
window.onresize = draw;
render();
if (api) {
  $("#status").hidden = false;
  $("#retry").onclick = () => refresh(true);
  refresh(true);
  window.addEventListener("focus", () => {
    if (ready && !pending && !$("dialog").open) refresh();
  });
  window.setInterval(() => {
    if (ready && !pending && !document.hidden && !$("dialog").open) refresh();
  }, 60000);
}
