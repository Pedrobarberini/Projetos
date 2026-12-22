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
import { mapSeat, stagePath, clamp } from "./venue.js";
import { createView } from "./venue-view.js";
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
  guestSession,
  importGuestOrders,
  reserve,
} from "./client.js";
const loginEnabled = api && import.meta.env?.VITE_FIREBASE_AUTH;
let auth,
  user = null,
  authLoading = !!loginEnabled,
  switching = false;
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
  updateVenue();
  try {
    localStorage.setItem("viuticket.theme", root.dataset.theme);
  } catch {
    // Nesta sessão, a escolha fica apenas na página.
  }
};
window.addEventListener("storage", (event) => {
  if (event.key === "viuticket.theme" || event.key === null) {
    applyTheme(event.newValue);
    updateVenue();
  }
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
  overview = true,
  angle = 0,
  tilt = 0,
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
  $("#depth").setAttribute("aria-pressed", String(view));
  $("#flat").setAttribute("aria-pressed", String(!view));
  $("#plot").innerHTML =
    `<svg viewBox="0 0 800 478"><defs><linearGradient id="light" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".18"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs><path d="${stagePath} L655 99 H145Z" fill="url(#light)"/><path d="${stagePath}" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" fill="none" style="filter:drop-shadow(0 0 7px var(--accent))"/><g fill="var(--muted)" font-size="13" font-weight="700" text-anchor="middle"><text x="400" y="62" letter-spacing="5">PALCO</text>` +
    seats
      .map(({ i, id, x, y, zone, r }) => {
        let { x: X, y: Y } = mapSeat({ x, y }),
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
  $("#scene canvas").setAttribute(
    "aria-label",
    overview
      ? "Vista geral do auditório"
      : "Vista da cadeira " + seats[focus].id,
  );
  $("#overall").setAttribute("aria-pressed", String(overview));
  $("#fromSeat").setAttribute("aria-pressed", String(!overview));
  $("#controls").innerHTML =
    '<button aria-label="Cadeira anterior" id="prev">❮</button><span aria-live="polite">' +
    labels[seats[focus].zone] +
    " · " +
    seats[focus].id +
    '</span><button aria-label="Próxima cadeira" id="next">❯</button>';
  $("#hint").textContent = overview
    ? "Toque para selecionar ou arraste para girar."
    : "Vista estimada. Arraste para olhar ao redor.";
  for (let dir of [-1, 1])
    $(dir < 0 ? "#prev" : "#next").onclick = () => {
      let a =
        cart.size > 0
          ? [...cart.keys()]
          : seats.filter((s) => !unavailable(s.i)).map((s) => s.i);
      if (!a.length) return;
      focus = a[(a.indexOf(focus) + dir + a.length) % a.length];
      angle = tilt = 0;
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
    `<div class="row total"><b>Total</b><strong>${money(total())}</strong></div>` +
    (api
      ? `<p>Ao confirmar, você reserva os lugares por ${holdMinutes} minutos. A seleção no mapa ainda não garante a reserva.</p>`
      : "") +
    `<button class="cta" id="buy" ${cart.size && ready && !pending && !authLoading ? "" : "disabled"}>Continuar ${icon("arrow-right")}</button>`;
  $(".preview").onclick = () => {
    setView(false);
    $("article").scrollIntoView({ block: "nearest" });
  };
  $("#buy").onclick = checkout;
  icons();
  updateVenue();
}
function toggle(i) {
  if (unavailable(i) || pending || !ready) return;
  $("#status").hidden = true;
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
  if (!view || !overview) angle = tilt = 0;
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
function setView(general) {
  overview = general;
  view = true;
  angle = tilt = 0;
  render();
}
$("#depth").onclick = () => setView(true);
$("#overall").onclick = () => setView(true);
$("#fromSeat").onclick = () => setView(false);
$("#centerView").onclick = () => {
  angle = tilt = 0;
  draw();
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
const sceneCanvas = $("#scene canvas");
let moveFrame = 0;
function move(deltaX, deltaY) {
  const speed = 2.55 / sceneCanvas.clientWidth;
  angle = clamp(
    angle + deltaX * speed,
    overview ? -0.93 : -Math.PI,
    overview ? 0.93 : Math.PI,
  );
  tilt = clamp(
    tilt + deltaY * speed,
    overview ? -0.445 : -0.9,
    overview ? 0.466 : 0.9,
  );
  if (!moveFrame)
    moveFrame = window.requestAnimationFrame(() => {
      moveFrame = 0;
      draw(true);
    });
}
for (const el of [sceneCanvas, $("#map")]) {
  el.onpointerdown = (e) => {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      e.target.closest("button") ||
      (!view && scale === 1)
    )
      return;
    let x = e.clientX,
      y = e.clientY,
      dragged = false;
    if (view) el.setPointerCapture(e.pointerId);
    el.onpointermove = (a) => {
      if (a.pointerId !== e.pointerId || !a.buttons) return;
      if (!dragged && Math.hypot(a.clientX - x, a.clientY - y) < 5) return;
      dragged = true;
      el.setPointerCapture(a.pointerId);
      if (view) move(a.clientX - x, a.clientY - y);
      else {
        dx += a.clientX - x;
        dy += a.clientY - y;
        transform();
      }
      x = a.clientX;
      y = a.clientY;
    };
    el.onpointerup = el.onpointercancel = (a) => {
      if (a.pointerId !== e.pointerId) return;
      el.onpointermove = el.onpointerup = el.onpointercancel = null;
      if (!view) return;
      if (moveFrame) window.cancelAnimationFrame(moveFrame);
      moveFrame = 0;
      if (!dragged && overview && a.type === "pointerup") {
        const i = venue.pick(el, a.clientX, a.clientY);
        if (i != null) toggle(i);
      } else draw();
    };
  };
}
sceneCanvas.onkeydown = (e) => {
  if (e.key === "Home") return $("#centerView").click();
  if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key))
    return;
  e.preventDefault();
  const step = sceneCanvas.clientWidth * 0.045;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight")
    move(e.key === "ArrowLeft" ? step : -step, 0);
  else move(0, e.key === "ArrowUp" ? step : -step);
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
              angle = tilt = 0;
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
    "<p>Toque nas cadeiras coloridas para selecionar ou remover. Use + e arraste o mapa para aproximar. Em Visão 3D, selecione os lugares na vista geral. Use “Da cadeira” para olhar ao redor e as setas para comparar os assentos. Centralizar devolve a vista ao palco.</p><p>Mapa fictício e vista estimada. A meia-entrada custa 50% do valor.</p>",
  );
function updateUser(next) {
  if (next?.uid !== user?.uid) {
    historyList = [];
    if (!switching) {
      if ($("dialog").open) $("dialog").close();
      $("#body").replaceChildren();
    }
  }
  user = next;
  const profile = $("#profile");
  const label = user?.displayName || user?.email || "Minha conta";
  profile.textContent = user
    ? label
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word.charAt(0))
        .join("")
        .toUpperCase()
    : "Entrar";
  profile.classList.toggle("sign-in", !user);
  profile.title = user ? label : "Entrar com o Google";
  profile.setAttribute("aria-label", user ? "Minha conta" : "Entrar");
}
async function configureLogin() {
  $("#profile").disabled = $("#orders").disabled = true;
  $("#profile").textContent = "…";
  try {
    const { startAuth } = await import("./auth.js");
    auth = await startAuth(updateUser);
  } catch {
    auth = null;
  }
  authLoading = false;
  updateUser(auth?.current() ?? null);
  $("#profile").disabled = $("#orders").disabled = false;
  render();
}
function loginBlock() {
  if (!loginEnabled || user) return "";
  if (!auth)
    return '<p role="alert">Login indisponível. Recarregue a página para tentar novamente. Como visitante, seu histórico fica neste navegador.</p>';
  return '<button class="google" id="googleLogin"><img alt="">Entrar com o Google</button><p class="auth-error" role="alert"></p>';
}
function bindLogin(after) {
  const button = $("#googleLogin");
  if (!button) return;
  button.querySelector("img").src = auth.logo;
  button.onclick = async () => {
    if (switching) return;
    const message = $(".auth-error");
    message.textContent = "";
    switching = button.disabled = true;
    const confirm = $("#confirm");
    if (confirm) confirm.disabled = true;
    try {
      await auth.login();
      updateUser(auth.current());
      if (button.isConnected && $("dialog").open && user) after();
    } catch (err) {
      message.textContent =
        err.code === "auth/popup-blocked"
          ? "Permita janelas pop-up para entrar com o Google."
          : err.code === "auth/popup-closed-by-user"
            ? "Login cancelado. Você pode tentar novamente."
            : "Não foi possível entrar. Confira sua conexão e tente novamente.";
    } finally {
      switching = button.disabled = false;
      if (confirm) confirm.disabled = false;
    }
  };
}
function accountName() {
  // Dados fornecidos pelo perfil entram apenas como texto.
  if (user && $(".account-name"))
    $(".account-name").textContent =
      user.email || user.displayName || "Minha conta";
}
function profilePanel() {
  if (user) {
    modal(
      "Minha conta",
      '<p class="account-name"></p><p>Use esta conta do Google em outro dispositivo para acessar suas reservas.</p>' +
        '<button id="myTickets" class="cta">Meus ingressos</button><button id="logout" class="choice">Sair da conta</button><p role="alert" class="auth-error"></p>',
    );
    accountName();
    $("#myTickets").onclick = () => $("#orders").click();
    $("#logout").onclick = async () => {
      const button = $("#logout");
      button.disabled = true;
      try {
        await auth.logout();
        updateUser(null);
      } catch {
        button.disabled = false;
        if (button.isConnected)
          $(".auth-error").textContent =
            "Não foi possível sair. Tente novamente.";
      }
    };
  } else if (loginEnabled) {
    modal(
      "Suas reservas",
      "<p>Entre para ver suas reservas em qualquer dispositivo. Se já reservou como visitante, você poderá transferir os pedidos deste navegador em Meus ingressos.</p>" +
        loginBlock(),
    );
    bindLogin(() => $("#orders").click());
  } else {
    modal(
      "Visitante",
      api
        ? "<p>Perfil de demonstração. Os pedidos ficam vinculados à sessão deste navegador. A limpeza dos dados do site remove o acesso ao histórico.</p>"
        : "<p>Perfil de demonstração. Os pedidos ficam salvos neste navegador.</p>",
    );
  }
}
$("#profile").onclick = profilePanel;
function reservationTime(order) {
  if (!api || !Number.isFinite(order.createdAt)) return "";
  const until = order.createdAt + holdMinutes * 60000;
  if (until <= Date.now()) return "<p>Reserva encerrada.</p>";
  const time = new Date(until).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `<p>Reserva até ${time} no seu horário local.</p>`;
}
const summary = (o) =>
  '<div class="item"><strong>' +
  shows[o.show] +
  "</strong><p>" +
  dates[o.show] +
  " • 21h00 • Aurora Hall<br>" +
  o.ids.map((i) => seats[i].id).join(", ") +
  " • " +
  money(o.total) +
  "</p>" +
  reservationTime(o) +
  "</div>";
async function offerImport(current) {
  const session = guestSession();
  const slot = $("#importSlot");
  if (!session || !slot) return;
  let guests;
  try {
    guests = await historyForSession();
  } catch {
    if (slot.isConnected)
      slot.textContent = "Não foi possível verificar os pedidos de visitante.";
    return;
  }
  if (
    !guests.length ||
    !slot.isConnected ||
    current !== user ||
    session !== guestSession()
  )
    return;
  slot.innerHTML =
    '<button class="choice" id="importReview">Trazer reservas deste navegador (' +
    guests.length +
    ")</button>";
  $("#importReview").onclick = () => {
    modal(
      "Transferir reservas?",
      '<p>Confirme que estes pedidos são seus. Eles serão movidos do perfil de visitante para a conta abaixo, sem alterar os prazos.</p><p class="account-name"></p>' +
        guests.map(summary).join("") +
        '<button class="cta" id="importConfirm">Transferir para minha conta</button><p role="alert" class="auth-error"></p>',
    );
    accountName();
    $("#importConfirm").onclick = async () => {
      const button = $("#importConfirm");
      button.disabled = true;
      try {
        if (current !== user) return;
        await importGuestOrders(current, session, guests);
        if (current === user && button.isConnected && $("dialog").open)
          $("#orders").click();
      } catch {
        button.disabled = false;
        if (button.isConnected)
          $(".auth-error").textContent =
            "Não foi possível transferir. Reabra Meus ingressos e confira os pedidos.";
      }
    };
  };
}
$("#orders").onclick = async () => {
  const current = user;
  if (api) {
    modal("Meus ingressos", "<p>Consultando pedidos…</p>");
    const heading = $("#body h2");
    try {
      const orders =
        loginEnabled && !current && !guestSession()
          ? []
          : await historyForSession(current);
      if (!heading.isConnected || !$("dialog").open || current !== user) return;
      historyList = orders;
    } catch {
      if (heading === $("#body h2"))
        heading.nextElementSibling.textContent =
          "Falha ao consultar pedidos. Tente novamente.";
      return;
    }
  }
  modal(
    "Meus ingressos",
    (current
      ? '<p class="account-name"></p><div id="importSlot"></div>'
      : loginEnabled
        ? "<p>Como visitante, você vê apenas as reservas deste navegador. Entre para acessar sua conta.</p>" +
          loginBlock()
        : "") +
      "<p>Demonstração • Sem validade para entrada</p>" +
      (historyList.map(summary).join("") || "Nenhum pedido ainda."),
  );
  accountName();
  if (current) await offerImport(current);
  else bindLogin(() => $("#orders").click());
};
function checkout() {
  if (!ready || pending || authLoading || !cart.size) return;
  const current = user;
  // Não deixe uma consulta em andamento alterar o pedido já em revisão.
  refreshing = null;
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
      (current
        ? '<p>Salvar na conta</p><p class="account-name"></p>'
        : loginEnabled
          ? "<p>Entre para acessar a reserva em outros dispositivos ou confirme como visitante neste navegador.</p>" +
            loginBlock()
          : "") +
      '<p id="notice" role="alert"></p><button class="cta" id="confirm">' +
      (loginEnabled && !current
        ? "Confirmar como visitante"
        : "Confirmar simulação") +
      "</button>",
  );
  accountName();
  bindLogin(checkout);
  const dialog = $("dialog"),
    confirm = $("#confirm");
  confirm.onclick = async () => {
    if (pending || switching || current !== user) return;
    let receipt = order;
    if (api) {
      pending = true;
      const login = $("#googleLogin");
      if (login) login.disabled = true;
      confirm.disabled = $("#close").disabled = true;
      dialog.oncancel = (e) => e.preventDefault();
      confirm.textContent = "Confirmando…";
      try {
        receipt = await reserve(payload, current);
        holds.push(
          ...receipt.ids.map((seat) => ({ show: receipt.show, seat })),
        );
      } catch (err) {
        if (current !== user) return;
        if (err.status === 409) {
          await refresh(true);
          modal(
            "Lugar indisponível",
            "<p>Outra pessoa ocupou uma das cadeiras. Confira o mapa e ajuste o pedido.</p>",
          );
        } else {
          $("#notice").textContent =
            err.status === 401
              ? "Sua sessão expirou. Entre novamente pela sua conta."
              : "Não foi possível confirmar. Consulte Meus ingressos ou tente novamente.";
          confirm.textContent = "Tentar novamente";
        }
        return;
      } finally {
        pending = false;
        if (login) login.disabled = false;
        confirm.disabled = $("#close").disabled = false;
        dialog.oncancel = null;
        render();
      }
    }
    if (current !== user) {
      cart.clear();
      render();
      return;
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
let refreshing = null;
async function refresh(initial = false) {
  if (refreshing && !initial) return;
  const request = Symbol();
  refreshing = request;
  try {
    const [status, map] = await Promise.all([
      inventory(),
      initial ? layout() : seats,
    ]);
    if (request !== refreshing) return;
    if (!initial && ready && JSON.stringify(status) === JSON.stringify(holds))
      return;
    const lost = ready
      ? [...cart.keys()].filter((i) =>
          status.some((h) => h.show === show && h.seat === i),
        )
      : [];
    holds = status;
    seats = map;
    cleanCart();
    ready = true;
    $("#status").hidden = !lost.length;
    $("#retry").hidden = true;
    if (lost.length)
      $("#statusText").textContent =
        "Outra pessoa reservou " +
        lost.map((i) => seats[i].id).join(", ") +
        ". Confira os lugares restantes no pedido.";
    render();
  } catch {
    if (request !== refreshing) return;
    ready = false;
    $("#status").hidden = false;
    $("#statusText").textContent = "Não foi possível atualizar a bilheteria.";
    $("#retry").hidden = false;
    render();
  } finally {
    if (request === refreshing) refreshing = null;
  }
}
const photo = new Image();

if (api) {
  photo.crossOrigin = "anonymous";
  photo.onerror = () => {
    photo.onerror = null;
    photo.src = new URL("./show.jpg", import.meta.url);
  };
  photo.onload = () => {
    $(".photo").style.backgroundImage = 'url("' + photo.src + '")';
  };
  photo.src = api + "/stage";
} else photo.src = new URL("./show.jpg", import.meta.url);
const venue = createView();
function updateVenue() {
  if (!$(".preview canvas")?.clientWidth && !sceneCanvas.clientWidth) return;
  const css = window.getComputedStyle(root);
  const palette = colors.slice(0, 4).map((name) => {
    const hex = css.getPropertyValue(name.slice(4, -1)).trim();
    return hex
      .slice(1)
      .match(/../g)
      .map((byte) => parseInt(byte, 16));
  });
  palette.push(root.dataset.theme === "jade" ? [107, 113, 121] : [73, 78, 101]);
  venue.update(seats, cart, unavailable, palette);
  draw();
}
function draw(moving = false) {
  if (view)
    venue.draw(sceneCanvas, focus, cart, overview, angle, tilt, false, moving);
  if (!moving) venue.draw($(".preview canvas"), focus, cart, false, 0, 0, true);
}
window.onresize = () => updateVenue();
render();
if (loginEnabled) configureLogin();
if (api) {
  $("#status").hidden = false;
  $("#retry").onclick = () => refresh(true);
  refresh(true);
  const sync = () => {
    if (ready && !pending && !document.hidden && !$("dialog").open) refresh();
  };
  window.addEventListener("focus", sync);
  document.addEventListener("visibilitychange", sync);
  window.setInterval(sync, 20000);
}
