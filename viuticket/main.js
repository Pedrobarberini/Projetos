import "@fontsource-variable/manrope";
import "./style.css";
import "./events.css";
import { startEvents } from "./events.js";
import { html, money, dateLabel, hour, program, withArt } from "./display.js";
import { ticketCents, initial } from "./functions/program.js";
import { suggestionPanel } from "./suggestion-panel.js";
import {
  review,
  summary,
  proof,
  startClock,
  stopClock,
} from "./reservations.js";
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
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Ruler,
  Users,
  Search,
} from "lucide";
import {
  makePlan,
  makeSeats,
  frame,
  floorSVG,
  middleSeat,
  visible,
} from "./floor.js";
import { visibility, warnings } from "./sight.js";
import { viewer } from "./viewer.js";
import { seatIndex, rowLabel } from "./functions/layout.js";
import { createArenaView } from "./arena-view.js";
import { clamp } from "./venue.js";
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
        Sparkles,
        ChevronLeft,
        ChevronRight,
        Ruler,
        Users,
        Search,
      },
    });
import {
  blocked,
  seats as demoSeats,
  maxSeats,
  holdMinutes,
} from "./functions/catalog.js";
import {
  api,
  inventory,
  catalog,
  adminAccess,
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

let currentEvent = initial[0],
  sectors,
  prices,
  labels,
  colors;
let plan,
  legacySeats,
  viewport,
  target,
  mapFrame = 0;
let seats = demoSeats,
  occupied = new Set(),
  ready = !api,
  pending = false;
let show = 0,
  cart = new Map(),
  assigned = new Map(),
  previewGroup = new Map(),
  historyList = api ? [] : readLocalOrders(),
  view = false,
  focus = 109,
  overview = true,
  angle = 0,
  tilt = 0,
  scale = 1,
  dx = 0,
  dy = 0;
const cost = (i) => ticketCents(currentEvent, i, cart.get(i)) / 100,
  total = () => [...cart.keys()].reduce((n, i) => n + cost(i), 0);
const unavailable = (i) =>
  (currentEvent.demoBlocked !== false && blocked(show, i)) ||
  (api
    ? occupied.has(i)
    : historyList.some((o) => o.show === show && o.ids.includes(i)));
const receiptGroups = new Map();
const memberAt = (i) => previewGroup.get(i) ?? assigned.get(i);
const eyeAt = (i) => memberAt(i)?.eye ?? profileView.eye();
function forgetGroup() {
  suggestionSettings = undefined;
  assigned.clear();
  previewGroup.clear();
}
function cleanCart() {
  for (let i of cart.keys())
    if (unavailable(i)) {
      cart.delete(i);
      assigned.delete(i);
    }
  // Se alguém ocupar o lugar em exibição, avise sem trocar a câmera por outra.
  if (view && !overview && seats[focus]) return;
  if (!seats[focus] || unavailable(focus)) {
    focus =
      cart.keys().next().value ?? seats.find((s) => !unavailable(s.i))?.i ?? 0;
    angle = tilt = 0;
  }
}
cleanCart();
let suggestionSettings, updateSuggestions;
const profileView = viewer(() => {
  if (plan && !$("#booking").hidden) render();
  updateSuggestions?.();
});
function sightNote(i, markup = false) {
  const text =
    warnings[visibility(plan, seats[i], undefined, assigned.get(i)?.eye)];
  if (!text) return "";
  return markup
    ? `<small class="sight-note" role="status">⚠ ${text} · estimativa</small>`
    : " · " + text;
}
// A cadeira em observação pode estar fora do pedido, por exemplo após uma busca.
function selectedSeat() {
  return cart.has(focus) ? focus : cart.keys().next().value;
}
function mapChoice() {
  if (target == null) return selectedSeat();
  return unavailable(target) ? undefined : target;
}
function showSeatBar() {
  const i = mapChoice();
  $("#seatBar").hidden = view || i == null;
  if (view || i == null) return;
  const s = seats[i];
  $("#seatName").textContent =
    s.id +
    " · " +
    currentEvent.sectors[s.zone].name +
    (assigned.has(i) ? " · " + assigned.get(i).name : "");
  $("#seatInfo").textContent =
    (cart.has(i)
      ? "No pedido · " + money(cost(i))
      : "Inteira · " + money(prices[s.zone])) + sightNote(i);
}
function updateScene(remaining) {
  const s = seats[focus],
    inCart = cart.has(focus);
  const compare = inCart && cart.size > 1;
  const member = memberAt(focus);
  const comparingGroup = previewGroup.has(focus);
  sceneCanvas.setAttribute(
    "aria-label",
    overview ? "Vista geral do auditório" : "Vista da cadeira " + s.id,
  );
  $("#overall").setAttribute("aria-pressed", String(overview));
  $("#fromSeat").setAttribute("aria-pressed", String(!overview));
  $("#viewSeat").textContent = currentEvent.sectors[s.zone].name + " · " + s.id;
  const taken = unavailable(focus);
  $("#prev").disabled = $("#next").disabled =
    !ready || remaining < (taken ? 1 : 2);
  $("#hint").textContent = overview
    ? seats.length > 1000
      ? "Toque para aproximar no mapa 2D ou arraste para girar."
      : "Toque para selecionar ou arraste para girar."
    : "Vista estimada. Arraste para olhar ao redor. " +
      (comparingGroup
        ? "Use as setas para comparar as vistas do grupo."
        : compare
          ? "Use as setas para comparar os lugares do pedido."
          : "Use as setas para ver outros lugares livres.");
  $("#simulation").hidden = overview;
  $("#viewMember").textContent = member
    ? member.name + " · Cadeira " + s.id
    : "";
  $("#heightLabel").textContent = member?.height ?? profileView.label();
  $("#editHeight").title = member
    ? "Ajustar alturas do grupo"
    : "Ajustar minha altura";
  $("#editHeight").disabled = authLoading;
  const warning =
    !overview && warnings[visibility(plan, s, undefined, eyeAt(focus))];
  $("#viewWarning").hidden = !warning;
  $("#viewWarning").textContent = warning
    ? "⚠ " + warning + " · estimativa da planta"
    : "";
  $("#seatActions").hidden = overview;
  const choose = $("#chooseSeat");
  choose.disabled = !ready || pending || (comparingGroup ? !remaining : taken);
  choose.textContent = comparingGroup
    ? taken
      ? "Lugar ocupado · Rever sugestões"
      : "Voltar às sugestões do grupo"
    : !ready
      ? "Consultando lugares…"
      : taken
        ? "Indisponível"
        : inCart
          ? "Remover " + s.id + " do pedido"
          : "Selecionar " + s.id + " · " + money(prices[s.zone]);
  choose.classList.toggle("in-cart", inCart && !comparingGroup);
}
function render() {
  if ($("#booking").hidden) return;
  let remaining = seats.length;
  if (api && (currentEvent.demoBlocked === false || show >= initial.length))
    remaining -= occupied.size;
  else for (const s of seats) if (unavailable(s.i)) remaining--;
  $("#available").textContent = !ready
    ? ""
    : remaining === 0
      ? "Sem lugares livres"
      : remaining === 1
        ? "1 lugar livre"
        : remaining.toLocaleString("pt-BR") + " lugares livres";
  $("#suggest").disabled = !ready || pending || !remaining || authLoading;
  $("#jumpToOrder").hidden = !cart.size;
  $("#jumpToOrder").textContent =
    "Ver pedido · " +
    cart.size +
    (cart.size === 1 ? " lugar" : " lugares") +
    " · " +
    money(total());
  $("#bookingTitle").textContent = currentEvent.title;
  $("#meta").innerHTML =
    "<span>" +
    icon("calendar-days") +
    dateLabel(currentEvent) +
    "</span><span>" +
    icon("clock") +
    hour(currentEvent) +
    "</span><span>" +
    icon("map-pin") +
    html(currentEvent.venue) +
    " • " +
    html(currentEvent.city) +
    "</span>";
  $("#map").hidden = view;
  $("#scene").hidden = !view;
  $("#flat").className = view ? "" : "active";
  $("#depth").className = view ? "active" : "";
  $("#depth").setAttribute("aria-pressed", String(view));
  $("#flat").setAttribute("aria-pressed", String(!view));
  $("#navigationMap").hidden = view;
  if (!view) drawMap();
  else $("#seatBar").hidden = true;
  $("footer").innerHTML = labels
    .map(
      (l, i) =>
        `<span><b class="dot" style="background:${colors[i]}"></b>${i < sectors.length ? i + 1 + " · " : ""}${l}${prices[i] !== undefined ? " · " + money(prices[i]) : ""}</span>`,
    )
    .join("");
  if (plan.obstacles?.length)
    $("footer").insertAdjacentHTML(
      "beforeend",
      '<span><b class="view-ring partial"></b>Visão parcial</span><span><b class="view-ring"></b>Visão obstruída</span>',
    );
  if (view) updateScene(remaining);
  const preview = selectedSeat();
  $("aside").innerHTML =
    `<div class="row"><h2>Seu pedido</h2><strong class="count">${cart.size}</strong></div>` +
    (preview == null
      ? ""
      : `<button class="preview" data-view="${preview}"><canvas></canvas><span>${icon("eye")} Vista 3D • ${seats[preview].id}</span></button>`) +
    ([...cart.keys()]
      .map(
        (i) =>
          `<div class="item"><div class="row"><span><b class="dot" style="background:${colors[seats[i].zone]}"></b><strong>${labels[seats[i].zone]} · ${seats[i].id}</strong></span><button aria-label="Remover ${seats[i].id}" data-remove="${i}">${icon("trash-2")}</button></div>${assigned.has(i) ? `<small class="assigned-member">${html(assigned.get(i).label)}</small>` : ""}${sightNote(i, true)}<button class="seat-view" data-view="${i}" aria-label="Ver palco em 3D da cadeira ${seats[i].id}">${icon("eye")} Ver palco em 3D</button><div class="row"><select aria-label="Tipo ${seats[i].id}" data-price="${i}"><option value="1">Inteira</option><option value=".5" ${cart.get(i) == 0.5 ? "selected" : ""}>Meia-entrada</option></select><strong>${money(cost(i))}</strong></div></div>`,
      )
      .join("") ||
      "<p>Selecione uma cadeira no mapa ou busque o código para ver o palco em 3D antes de reservar.</p>") +
    `<div class="row total" aria-live="polite"><b>Total simulado</b><strong>${money(total())}</strong></div>` +
    (api
      ? `<p>Os lugares ficam reservados por ${holdMinutes} minutos após a confirmação. Não há cobrança.</p>`
      : "") +
    `<button class="cta" id="buy" ${cart.size && ready && !pending && !authLoading ? "" : "disabled"}>Revisar pedido ${icon("arrow-right")}</button>`;
  $("#buy").onclick = checkout;
  icons();
  updateVenue();
}
function toggle(i) {
  if (unavailable(i) || pending || !ready) return;
  $("#status").hidden = true;
  if (!cart.has(i) && cart.size >= maxSeats)
    return modal(
      "Limite por pedido",
      "<p>Selecione até " + maxSeats + " lugares por vez.</p>",
    );
  if (cart.has(i)) {
    cart.delete(i);
    assigned.delete(i);
    if (!view || overview) {
      if (focus === i) focus = selectedSeat() ?? i;
      if (target === i) target = selectedSeat();
    }
  } else {
    cart.set(i, 1);
    target = focus = i;
  }
  if (!view || !overview) angle = tilt = 0;
  render();
}
document.onclick = (e) => {
  const d = e.target.closest("[data-i],[data-remove],[data-view]")?.dataset;
  if (d?.view != null) return seeStage(+d.view);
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
  if (!e.target.matches("[data-price]")) return;
  cart.set(+e.target.dataset.price, +e.target.value);
  render();
  $('[data-price="' + e.target.dataset.price + '"]').focus({
    preventScroll: true,
  });
};
$("#flat").onclick = () => {
  if (!view) return;
  previewGroup.clear();
  const locate = !overview;
  view = false;
  if (locate) {
    target = focus;
    if ($("#seatSearch").value) $("#seatSearch").value = seats[focus].id;
  }
  render();
  if (locate && (!visible(seats[focus], viewport, -0.4) || !$("#plot .seat")))
    reveal(focus);
};
function setView(general) {
  overview = general;
  view = true;
  angle = tilt = 0;
  render();
}
function seeStage(i, group = new Map()) {
  if (i == null || unavailable(i)) return;
  previewGroup = group;
  focus = i;
  setView(false);
  sceneCanvas.focus({ preventScroll: true });
  $("#scene").scrollIntoView({ block: "nearest" });
}
$("#seeStage").onclick = () => seeStage(mapChoice());
$("#depth").onclick = () => {
  if (view) return;
  const i = mapChoice();
  if (i == null) setView(true);
  else seeStage(i);
};
$("#overall").onclick = () => {
  previewGroup.clear();
  setView(true);
};
$("#fromSeat").onclick = () => setView(false);
$("#editHeight").onclick = () => {
  if (memberAt(focus)) return $("#suggest").click();
  modal("Ajustar vista 3D", "");
  profileView.attach($("#body"), true);
  $("#heightCm").focus();
};
$("#audienceMode").onchange = () => updateVenue();
$("#chooseSeat").onclick = () =>
  previewGroup.has(focus) ? $("#suggest").click() : toggle(focus);
$("#backToMap").onclick = () => {
  $("#flat").click();
  const seat = $('#plot [data-i="' + focus + '"]') ?? $("#flat");
  seat.focus({ preventScroll: true });
  $("#map").scrollIntoView({ block: "nearest" });
};
for (const dir of [-1, 1]) {
  $(dir < 0 ? "#prev" : "#next").onclick = () => {
    if (previewGroup.has(focus)) {
      const group = [...previewGroup.keys()];
      focus = group[(group.indexOf(focus) + dir + group.length) % group.length];
    } else if (cart.size > 1 && cart.has(focus)) {
      const a = [...cart.keys()];
      focus = a[(a.indexOf(focus) + dir + a.length) % a.length];
    } else {
      let next = focus;
      do {
        next = (next + dir + seats.length) % seats.length;
      } while (next !== focus && unavailable(next));
      focus = next;
    }
    angle = tilt = 0;
    render();
  };
}
$("#centerView").onclick = () => {
  angle = tilt = 0;
  draw();
};

function baseFrame() {
  const width = $("#map").clientWidth || 800;
  return frame(plan, width < 560 ? 1.06 : 1.68);
}
function drawMap() {
  if (!plan || view || $("#booking").hidden) return;
  const base = baseFrame();
  scale = clamp(scale, 1, Math.max(2, base.w / 9));
  const bound = (v, size) => clamp(v, -size / 2, size / 2);
  dx = scale === 1 ? 0 : bound(dx, plan.width);
  dy = scale === 1 ? 0 : bound(dy, plan.height);
  viewport = frame(plan, base.w / base.h, scale, plan.cx + dx, plan.cy + dy);
  $("#plot").innerHTML = floorSVG(plan, viewport, colors, {
    seats,
    cart,
    unavailable,
    prices: prices.map(money),
    target,
  });
  const current = seats[target];
  $("#mapTip").textContent = current
    ? current.id +
      " · " +
      currentEvent.sectors[current.zone].name +
      " · " +
      (unavailable(target)
        ? "Indisponível"
        : money(cart.has(target) ? cost(target) : prices[current.zone]) +
          sightNote(target))
    : viewport.w > 48
      ? "Toque em uma área ou escolha um setor para ver as cadeiras."
      : scale > 1
        ? "Arraste para explorar. Toque em uma cadeira para selecionar."
        : "Toque em uma cadeira ou use + para ampliar.";
  $("#minus").disabled = scale === 1;
  $("#plus").disabled = scale >= Math.max(2, base.w / 9);
  showSeatBar();
}
function reveal(i) {
  const s = seats[i];
  target = i;
  dx = s.mx - plan.cx;
  dy = s.my - plan.cy;
  scale = Math.max(1, baseFrame().w / ($("#map").clientWidth < 500 ? 12 : 18));
  $("#sectorPicker").value = String(s.zone);
  drawMap();
}
$("#locate").onsubmit = (e) => {
  e.preventDefault();
  const i = seatIndex(currentEvent, $("#seatSearch").value);
  if (i < 0) {
    target = undefined;
    drawMap();
    $("#mapTip").textContent =
      "Cadeira inexistente neste mapa. Use a letra da fileira e o número, como A10.";
    return;
  }
  reveal(i);
};
$("#sectorPicker").onchange = (e) => {
  if (e.target.value === "") return $("#reset").click();
  const b = plan.blocks[Number(e.target.value)];
  reveal(middleSeat(b));
};
$("#plot").onclick = (e) => {
  const block = e.target.closest("[data-block]");
  if (!block) return;
  const b = plan.blocks[Number(block.dataset.block)],
    rect = $("#plot").getBoundingClientRect();
  if (!rect.width) return reveal(middleSeat(b));
  const x =
    viewport.x + viewport.w * ((e.clientX - rect.left) / rect.width - 0.5);
  const y =
    viewport.y + viewport.h * ((e.clientY - rect.top) / rect.height - 0.5);
  reveal(nearest(x, y, b.start, b.count));
};
function nearest(x, y, start = 0, count = seats.length) {
  let closest = Infinity,
    index = start;
  for (let i = start; i < start + count; i++) {
    const s = seats[i],
      d = (s.mx - x) ** 2 + (s.my - y) ** 2;
    if (d < closest) {
      closest = d;
      index = i;
    }
  }
  return index;
}
$("#plus").onclick = () => {
  if (viewport.w > 48) {
    // O centro da arena pode estar vazio mesmo com milhares de lugares.
    reveal(nearest(viewport.x, viewport.y));
    return;
  }
  scale *= 1.7;
  drawMap();
};
$("#reset").onclick = () => {
  $("#sectorPicker").value = "";
  $("#seatSearch").value = "";
  scale = 1;
  dx = dy = 0;
  target = undefined;
  drawMap();
};
$("#minus").onclick = () => {
  if (scale <= 1.71) return $("#reset").click();
  scale /= 1.7;
  target = undefined;
  drawMap();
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
        dx -= ((a.clientX - x) * viewport.w) / el.clientWidth;
        dy -= ((a.clientY - y) * viewport.h) / el.clientHeight;
        target = undefined;
        $("#sectorPicker").value = "";
        if (!mapFrame)
          mapFrame = window.requestAnimationFrame(() => {
            mapFrame = 0;
            drawMap();
          });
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
        if (i != null) {
          if (seats.length > 1000) {
            view = false;
            render();
            reveal(i);
          } else toggle(i);
        }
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
  const dialog = $("dialog");
  $("#body").innerHTML =
    '<h2 id="dialogTitle" tabindex="-1">' + title + "</h2>" + html;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $("#dialogTitle").focus({ preventScroll: true });
  startClock();
}
$("dialog").addEventListener("close", () => {
  if ($("dialog").open) return;
  updateSuggestions = undefined;
  stopClock();
  if (api && !$("#booking").hidden && ready && !pending && $("[data-until]"))
    refresh();
});
$("#close").onclick = () => $("dialog").close();
function showOrder() {
  $("aside").focus({ preventScroll: true });
  $("aside").scrollIntoView({ block: "nearest" });
}
$("#jumpToOrder").onclick = showOrder;
$("#suggest").onclick = () => {
  if (!ready || pending || authLoading) return;
  suggestionSettings ??= {
    zone: -1,
    count: cart.size || 1,
    full: $("#audienceMode").value === "full",
  };
  const settings = suggestionSettings;
  const useMode = () => {
    $("#audienceMode").value = settings.full ? "full" : "occupied";
  };
  updateSuggestions = suggestionPanel({
    modal,
    plan,
    seats,
    legacySeats,
    profile: profileView,
    prices,
    sectors,
    cart,
    unavailable,
    settings,
    availability: () => (ready ? occupied : null),
    refresh: async () => {
      if (!api) return;
      refreshing = null;
      await refresh();
    },
    preview(i, people) {
      useMode();
      seeStage(i, people);
    },
    select(ids, people) {
      useMode();
      previewGroup.clear();
      assigned = people;
      cart = new Map(ids.map((i) => [i, cart.get(i) ?? 1]));
      focus = ids[0];
      view = false;
      angle = tilt = 0;
      if (baseFrame().w > 48) reveal(ids[Math.floor(ids.length / 2)]);
      else $("#reset").click();
      render();
      showOrder();
    },
  });
};
$("#help").onclick = () =>
  modal(
    "Como escolher",
    "<p>Toque nas cadeiras coloridas para selecionar ou remover. Escolha um setor ou busque um código, como AA15. Use + e arraste o mapa para explorar.</p><p>Para sentar em grupo, abra “Sugerir lugares” e escolha de 2 a 10 pessoas. Informe a altura de cada uma e confira “Quem senta onde”. Use “Ver 3D” para comparar as vistas antes de selecionar o grupo.</p><p>Toque em “Ver palco em 3D” no mapa ou no pedido. Arraste para olhar ao redor e use as setas para comparar os lugares. Centralizar devolve a vista ao palco.</p><p>Ajuste sua altura no perfil ou na vista da cadeira. A ocupação atual mostra pessoas simuladas nos lugares indisponíveis. Escolha “Lotação máxima” ou “Sem público” para comparar.</p><p>A vista é uma estimativa da planta. Só a confirmação do pedido reserva os lugares. A meia-entrada custa 50% do valor.</p>",
  );
function updateUser(next) {
  if (next?.uid !== user?.uid) {
    if (user || !switching) {
      forgetGroup();
      receiptGroups.clear();
    }
    historyList = [];
    if (!switching) {
      if ($("dialog").open) $("dialog").close();
      $("#body").replaceChildren();
    }
  }
  user = next;
  profileView.switchUser(next);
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
    const current = user,
      panel = $("#myTickets");
    adminAccess(current)
      .then(() => {
        if (current === user && panel.isConnected)
          panel.insertAdjacentHTML(
            "afterend",
            '<a class="choice admin-link" href="/admin">Painel administrativo →</a>',
          );
      })
      .catch(() => {});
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
  profileView.attach($("#body"));
}
$("#profile").onclick = profilePanel;
function receiptPanel(o, confirmed = false, saved = true) {
  modal(
    confirmed ? "Reserva confirmada" : "Comprovante de reserva",
    proof(o, receiptGroups.get(o.id ?? o)) +
      (receiptGroups.has(o.id ?? o)
        ? "<p>Os nomes ficam só nesta página. Imprima o comprovante para guardar a distribuição do grupo.</p>"
        : "") +
      (confirmed
        ? `<p>${!saved ? "Disponível apenas nesta página." : user ? "Salva na sua conta em Meus ingressos." : "Salva em Meus ingressos neste navegador."}</p>`
        : "") +
      '<button class="cta" id="toOrders">Meus ingressos</button>' +
      '<div class="pass-actions"><button id="printProof">Imprimir comprovante</button>' +
      '<button id="reopenMap">Ver mapa</button></div>',
  );
  $("#toOrders").onclick = () => $("#orders").click();
  $("#printProof").onclick = () => window.print();
  $("#reopenMap").onclick = () => openMap(o.show);
}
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
      if (heading === $("#body h2") && $("dialog").open && current === user) {
        modal(
          "Meus ingressos",
          '<p role="alert">Falha ao consultar pedidos.</p><button class="cta" id="retryOrders">Tentar novamente</button>',
        );
        $("#retryOrders").onclick = () => $("#orders").click();
      }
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
      (historyList.length
        ? "<p>Reservas simuladas, sem validade para entrada. Horários de expiração no seu fuso local.</p>" +
          historyList
            .map(
              (o, i) =>
                `<section class="history-entry">${summary(o)}<button class="see-proof" data-proof="${i}">Ver comprovante <span aria-hidden="true">→</span></button></section>`,
            )
            .join("")
        : '<p>Nenhuma reserva ainda. Escolha um evento para ver os lugares disponíveis.</p><button id="findEvents" class="cta">Explorar eventos</button>'),
  );
  if ($("#findEvents")) $("#findEvents").onclick = () => $("#events").click();
  document.querySelectorAll("[data-proof]").forEach((button) => {
    button.onclick = () =>
      receiptPanel(historyList[Number(button.dataset.proof)]);
  });
  accountName();
  if (current) await offerImport(current);
  else bindLogin(() => $("#orders").click());
};
function checkout() {
  if (!ready || pending || authLoading || !cart.size) return;
  const current = user;
  // Não deixe uma consulta em andamento alterar o pedido já em revisão.
  refreshing = null;
  const order = {
    show,
    event: currentEvent,
    ids: [...cart.keys()],
    total: total(),
  };
  const payload = api
    ? {
        id: crypto.randomUUID(),
        show,
        revision: currentEvent.revision,
        items: [...cart].map(([seat, rate]) => ({ seat, rate })),
      }
    : null;
  modal(
    "Revisar pedido",
    review(order, cart, assigned) +
      '<button class="edit-order" id="editOrder">Alterar lugares ou tipos</button>' +
      "<p>Nenhum valor será cobrado." +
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
        : "Confirmar reserva") +
      "</button>",
  );
  $("#editOrder").onclick = () => {
    $("dialog").close();
    showOrder();
  };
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
      const edit = $("#editOrder");
      edit.disabled = true;
      confirm.disabled = $("#close").disabled = true;
      dialog.oncancel = (e) => e.preventDefault();
      confirm.textContent = "Confirmando…";
      try {
        receipt = await reserve(payload, current);
        if (show === receipt.show)
          for (const id of receipt.ids) occupied.add(id);
      } catch (err) {
        if (current !== user) return;
        if (err.status === 412) {
          modal(
            "Evento atualizado",
            '<p>Os dados do evento mudaram ou as reservas foram encerradas. Recarregue a página para consultar a programação atual. Nenhuma reserva foi criada.</p><button class="cta" id="reloadCatalog">Atualizar página</button>',
          );
          $("#reloadCatalog").onclick = () => window.location.reload();
        } else if (err.status === 409) {
          await refresh(true);
          if (current !== user) return;
          const taken = order.ids.filter((i) => unavailable(i));
          modal(
            "Lugar indisponível",
            "<p>" +
              (taken.length
                ? "Outra pessoa reservou " +
                  taken.map((i) => seats[i].id).join(", ") +
                  "."
                : "Outra pessoa ocupou uma das cadeiras.") +
              " Este pedido não foi confirmado. Confira os lugares restantes no mapa.</p>" +
              '<button class="cta" id="adjustOrder">Ajustar pedido</button>',
          );
          $("#adjustOrder").onclick = () => dialog.close();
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
        edit.disabled = false;
        confirm.disabled = $("#close").disabled = false;
        dialog.oncancel = null;
        render();
      }
    }
    if (current !== user) {
      cart.clear();
      forgetGroup();
      render();
      return;
    }
    if (assigned.size)
      receiptGroups.set(receipt.id ?? receipt, new Map(assigned));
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
    forgetGroup();
    view = false;
    focus = seats.find((s) => !unavailable(s.i))?.i ?? 0;
    render();
    receiptPanel(receipt, true, saved);
  };
}
let refreshing = null;
async function refresh(initial = false) {
  if (refreshing && !initial) return;
  const request = Symbol();
  refreshing = request;
  try {
    const next = await inventory(show, seats.length, loginEnabled);
    if (request !== refreshing) return;
    if (!initial && ready && next.size === occupied.size) {
      let changed = false;
      for (const i of next)
        if (!occupied.has(i)) {
          changed = true;
          break;
        }
      if (!changed) return;
    }
    const lost = ready ? [...cart.keys()].filter((i) => next.has(i)) : [];
    occupied = next;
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
let venue;
function updateVenue() {
  if ($("#booking").hidden) return;
  if (!$(".preview canvas")?.clientWidth && !sceneCanvas.clientWidth) return;
  venue ??= legacySeats ? createView() : createArenaView(plan);
  const css = window.getComputedStyle(root);
  const palette = colors.slice(0, -1).map((name) => {
    const hex = css.getPropertyValue(name.slice(4, -1)).trim();
    return hex
      .slice(1)
      .match(/../g)
      .map((byte) => parseInt(byte, 16));
  });
  palette.push(root.dataset.theme === "jade" ? [107, 113, 121] : [73, 78, 101]);
  venue.update(legacySeats ?? seats, cart, unavailable, palette, {
    eye: profileView.eye(),
    eyeAt,
    mode: $("#audienceMode").value,
  });
  draw();
}
function audienceNote(impact) {
  const note = $("#audienceStatus");
  const live = $("#audienceMode").value === "occupied";
  const messages = {
    center: "O público simulado pode encobrir o centro do palco.",
    partial: "O público simulado pode encobrir parte do palco.",
    clear: "A simulação não detectou bloqueio pelo público.",
    empty: live
      ? "Nenhum lugar ocupado à frente nesta área. Experimente a lotação máxima."
      : "Não há espectadores à frente nesta área.",
    off: "Público oculto para comparação.",
  };
  const text =
    live && !ready
      ? "Ocupação indisponível no momento."
      : (messages[impact] ?? "") +
        (seats.length > 1000 && impact && impact !== "off"
          ? " Simulação limitada aos assentos próximos."
          : "");
  if (note.textContent !== text) note.textContent = text;
  note.classList.toggle(
    "sight-note",
    impact === "center" || impact === "partial",
  );
}
function draw(moving = false) {
  if (!venue || $("#booking").hidden) return;
  if (view) {
    const impact = venue.draw(
      sceneCanvas,
      focus,
      cart,
      overview,
      angle,
      tilt,
      false,
      moving,
    );
    if (!overview && !moving) audienceNote(impact);
  }
  const preview = $(".preview canvas");
  if (!moving && preview)
    venue.draw(preview, selectedSeat(), cart, false, 0, 0, true);
}
window.onresize = () => {
  drawMap();
  updateVenue();
};
let openMap;
async function initialize() {
  if (loginEnabled) {
    $("#profile").disabled = $("#orders").disabled = true;
    $("#agenda").hidden = true;
    $("#loading").hidden = false;
    try {
      const events = await catalog();
      program.splice(
        0,
        program.length,
        ...events.map(withArt).sort((a, b) => a.start.localeCompare(b.start)),
      );
    } catch {
      $("#loading").innerHTML =
        '<p>Não foi possível carregar os eventos.</p><button class="choice">Tentar novamente</button>';
      $("#loading button").onclick = () => window.location.reload();
      return;
    }
    $("#loading").hidden = true;
  }
  openMap = startEvents({
    icons,
    onPage(event) {
      refreshing = null;
      if ($("dialog").open && !pending) $("dialog").close();
      if (!event) return;
      const { id: index, cover } = event;
      currentEvent = event;
      if (index !== show) forgetGroup();
      previewGroup.clear();
      sectors = event.sectors.map((s) => html(s.name));
      prices = event.sectors.map((s) => s.cents / 100);
      labels = [...sectors, "Selecionado", "Indisponível"];
      colors = [
        "var(--premium)",
        "var(--plateia-a)",
        "var(--plateia-b)",
        "var(--zone4)",
        "var(--zone5)",
        "var(--zone6)",
      ]
        .slice(0, sectors.length)
        .concat("var(--accent)", "var(--off)");
      plan = makePlan(event);
      seats = makeSeats(plan);
      legacySeats =
        !event.drawing && event.sectors.every((s) => s.end !== undefined)
          ? demoSeats.map((s) => ({ ...s, zone: seats[s.i].zone }))
          : null;
      venue = null;
      $("#sectorPicker").innerHTML =
        '<option value="">Mapa completo</option>' +
        plan.blocks
          .map(
            (b) =>
              `<option value="${b.zone}">${b.zone + 1} · ${sectors[b.zone]} · ${rowLabel(b.first)}–${rowLabel(b.first + b.rows - 1)} (${b.columns} por fileira)</option>`,
          )
          .join("");
      if (index !== show) {
        $("#audienceMode").value = "occupied";
        show = index;
        cart.clear();
        occupied.clear();
        focus = seats.find((s) => !unavailable(s.i))?.i ?? 0;
        view = false;
        angle = tilt = 0;
      }
      cleanCart();
      $("#seatSearch").value = "";
      scale = 1;
      dx = dy = 0;
      target = undefined;
      $(".photo").style.backgroundImage = 'url("' + cover + '")';
      if (api) {
        ready = false;
        $("#statusText").textContent = "Consultando a bilheteria…";
        $("#status").hidden = false;
        $("#retry").hidden = true;
        refresh(true);
      }
      render();
    },
  });
  if (loginEnabled) configureLogin();
}
initialize();
if (api) {
  $("#retry").onclick = () => refresh(true);
  const sync = () => {
    if (
      !$("#booking").hidden &&
      ready &&
      !pending &&
      !document.hidden &&
      !$("dialog").open
    )
      refresh();
  };
  window.addEventListener("focus", sync);
  document.addEventListener("visibilitychange", sync);
  window.setInterval(sync, 20000);
}
