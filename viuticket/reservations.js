import { holdMinutes } from "./functions/catalog.js";
import { seatName } from "./functions/layout.js";
import { initial, ticketCents, zoneFor } from "./functions/program.js";
import { money, html, schedule, program, defaultCover } from "./display.js";
import { serverNow } from "./client.js";
import { orderSight } from "./floor.js";
const eventOf = (o) => o.event ?? initial[o.show];
const seatNames = (o) => o.ids.map((i) => seatName(eventOf(o), i)).join(", ");

// A planta tem corredores entre os blocos. Não junte lugares separados por um deles.
export function suggestSeats(layout, zone, count, unavailable) {
  let best = [],
    distance = Infinity;
  for (const first of layout) {
    if (first.zone !== zone) continue;
    const last = layout[first.i + count - 1];
    if (!last || last.r !== first.r || last.x - first.x > count - 1 + 0.01)
      continue;
    const center = Math.abs((first.x + last.x) / 2);
    if (center >= distance) continue;
    let i = first.i;
    while (i <= last.i && !unavailable(i)) i++;
    if (i <= last.i) continue;
    best = Array.from({ length: count }, (_, j) => first.i + j);
    distance = center;
    if (!distance) break;
  }
  return best;
}

function eventHeading(o) {
  const event = eventOf(o);
  return `<div class="pass-head"><img src="${program.find((e) => e.id === o.show)?.cover ?? defaultCover(o.show)}" alt="">
    <div><strong>${html(event.title)}</strong><small>${html(schedule(event))}</small>
    <small>${html(event.venue)} · ${html(event.city)}</small></div></div>`;
}

function totalLine(o) {
  return `<div class="row pass-total"><b>Total simulado</b><strong>${money(o.total)}</strong></div>`;
}

export function review(o, cart) {
  const warning = orderSight(eventOf(o));
  return `<div class="pass">${eventHeading(o)}
    ${o.ids
      .map((i) => {
        const id = seatName(eventOf(o), i);
        const event = eventOf(o);
        const zone = zoneFor(event, i);
        const rate = cart.get(i);
        const note = warning(i);
        return `<div class="row pass-seat"><div><b>${html(event.sectors[zone].name)} · ${id}</b>
        <small>${rate === 1 ? "Inteira" : "Meia-entrada"}</small>${note ? `<small class="sight-note">⚠ ${note} · estimativa</small>` : ""}</div>
        <b>${money(ticketCents(event, i, rate) / 100)}</b></div>`;
      })
      .join("")}
    ${totalLine(o)}</div>`;
}

function status(o) {
  return Number.isFinite(o.createdAt)
    ? `<div class="pass-status" data-until="${o.createdAt + holdMinutes * 60000}"></div>`
    : "";
}

export function summary(o) {
  return `<div class="pass">${eventHeading(o)}${status(o)}
    <div class="row pass-summary"><b>${seatNames(o)}</b><strong>${money(o.total)}</strong></div></div>`;
}

export function proof(o) {
  const code = /^[a-f0-9]{8}-/i.test(o.id)
    ? "VT-" + o.id.slice(0, 8).toUpperCase()
    : "";
  const date = Number.isFinite(o.createdAt)
    ? new Date(o.createdAt).toLocaleString("pt-BR")
    : "";
  const event = eventOf(o);
  const warning = orderSight(event);
  const notices = o.ids
    .map((i) => {
      const note = warning(i);
      return note
        ? `<small class="sight-note">${seatName(event, i)} · ${note} · estimativa</small>`
        : "";
    })
    .join("");
  const lines = event.sectors.map(({ name }, zone) => {
    const ids = o.ids.filter((i) => zoneFor(event, i) === zone);
    return ids.length
      ? `<div class="row pass-seat"><b>${html(name)}</b><strong>${seatNames({ ids, event })}</strong></div>`
      : "";
  });
  return `<div class="pass proof">${eventHeading(o)}${status(o)}
    ${lines.join("")}${notices}${totalLine(o)}
    <div class="pass-stub"><b>ViuTicket · ${code || "Demonstração"}</b><small>${date}</small>
    <small>Simulação sem cobrança. Não vale para entrada.</small></div></div>`;
}

// Um único relógio por diálogo, inclusive no histórico com vários pedidos.
let timer;
export function stopClock() {
  window.clearInterval(timer);
}
export function startClock() {
  stopClock();
  const counters = [...document.querySelectorAll("#body [data-until]")];
  const tick = () => {
    const now = serverNow();
    let running = false;
    for (const el of counters) {
      if (el.classList.contains("expired")) continue;
      const until = Number(el.dataset.until);
      // O cabeçalho HTTP Date tem precisão de segundos.
      const left = Math.min(holdMinutes * 60, Math.ceil((until - now) / 1000));
      if (left <= 0) {
        el.classList.add("expired");
        el.textContent = "Reserva encerrada";
        continue;
      }
      running = true;
      if (!el.firstElementChild) {
        const time = new Date(until).toLocaleTimeString("pt-BR");
        el.innerHTML = `Reserva até ${time}<b role="timer" aria-label="Tempo restante"></b>`;
      }
      el.firstElementChild.textContent = [Math.floor(left / 60), left % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
    }
    if (!running) stopClock();
    return running;
  };
  if (tick()) timer = window.setInterval(tick, 1000);
}
