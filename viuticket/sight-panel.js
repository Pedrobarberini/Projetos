import { seatIndex } from "./functions/layout.js";
import { visibility, warnings } from "./sight.js";
import { html } from "./display.js";

const $ = (s) => document.querySelector(s);
const fmt = (n) => n.toLocaleString("pt-BR");
export function sightPanel({ getSeats, look }) {
  let plan,
    sectors,
    timer,
    affected = [],
    filtered = [],
    selected = -1,
    ready = false;
  const panel = $("#sightPanel"),
    zone = $("#sightSector"),
    filter = $("#sightFilter");
  function clear() {
    clearTimeout(timer);
    affected = [];
    filtered = [];
    selected = -1;
    ready = false;
    plan = null;
    panel.hidden = true;
    $("#sightCount").textContent =
      $("#sightResult").textContent =
      $("#sightIndex").textContent =
        "";
    $("#sightList").replaceChildren();
    $("#inspectCode").value = "";
    $("#prevRisk").disabled = $("#nextRisk").disabled = true;
  }
  function reset() {
    clear();
    zone.replaceChildren();
    filter.value = "0";
  }
  function page() {
    if (!ready) return;
    const rows = getSeats();
    const n = filtered.length,
      index = filtered.indexOf(selected);
    $("#sightIndex").textContent = n
      ? index < 0
        ? fmt(n) + " com alerta"
        : fmt(index + 1) + " de " + fmt(n)
      : "Sem alertas neste filtro";
    $("#prevRisk").disabled = $("#nextRisk").disabled = !n;
    const begin = Math.max(0, Math.floor(index / 10) * 10);
    $("#sightList").innerHTML = filtered
      .slice(begin, begin + 10)
      .map(
        (i) =>
          `<button type="button" aria-pressed="${selected === i}" data-seat="${i}" data-severity="${rows[i].sight}" title="${warnings[rows[i].sight]}">${rows[i].id}</button>`,
      )
      .join("");
  }
  function inspect(i, changeCamera = true) {
    if (!plan) return;
    const s = getSeats()[i],
      result = $("#sightResult");
    if (!s) {
      result.textContent =
        "Cadeira não encontrada. Use as letras da fileira e o número.";
      result.dataset.severity = "";
      return;
    }
    selected = i;
    const causes = [];
    const risk = visibility(plan, s, causes);
    result.dataset.severity = String(risk);
    result.textContent =
      s.id +
      " · " +
      (sectors[s.zone].name || "Setor " + (s.zone + 1)) +
      " · " +
      (warnings[risk] || "Sem obstrução detectada") +
      (causes.length ? " · " + causes.join(", ") : "");
    $("#inspectCode").value = s.id;
    page();
    if (changeCamera) look(i);
  }
  function apply() {
    if (!ready) return;
    const seats = getSeats();
    const sector = Number(zone.value),
      severity = Number(filter.value);
    const counts = [0, 0, 0];
    filtered = affected.filter((i) => {
      const s = seats[i];
      if (sector >= 0 && s.zone !== sector) return false;
      counts[s.sight]++;
      return !severity || s.sight === severity;
    });
    $("#sightCount").textContent =
      "Parcial · " + fmt(counts[1]) + "   /   Total · " + fmt(counts[2]);
    page();
  }
  function update(next, list) {
    const keep = selected;
    clear();
    if (!next?.obstacles?.length) return;
    plan = next;
    sectors = list;
    panel.hidden = false;
    const previous = zone.value;
    zone.innerHTML =
      '<option value="-1">Todos os setores</option>' +
      list
        .map(
          (s, i) =>
            `<option value="${i}">${html(s.name || "Setor " + (i + 1))}</option>`,
        )
        .join("");
    zone.value =
      previous !== "" && Number(previous) < list.length ? previous : "-1";
    $("#sightMethod").textContent =
      "Estimativa com 27 pontos a 1,45 m acima do palco e olhos a 1,23 m acima da fileira. O alerta considera apenas paredes e pilares marcados. A reserva continua disponível.";
    $("#sightCount").textContent =
      "Analisando " + fmt(plan.count) + " lugares…";
    let i = 0;
    function scan() {
      const rows = getSeats(),
        deadline = performance.now() + 10;
      do {
        const end = Math.min(i + 256, rows.length);
        for (; i < end; i++) if (visibility(plan, rows[i])) affected.push(i);
      } while (i < rows.length && performance.now() < deadline);
      if (i < rows.length) {
        $("#sightCount").textContent =
          "Analisando · " + Math.floor((i * 100) / rows.length) + "%";
        timer = setTimeout(scan, 0);
      } else {
        ready = true;
        apply();
        if (selected < 0 && keep >= 0 && rows[keep]) inspect(keep, false);
      }
    }
    timer = setTimeout(scan, 140);
  }
  $("#sightList").onclick = (e) => {
    const button = e.target.closest("[data-seat]");
    if (button) inspect(Number(button.dataset.seat));
  };
  zone.onchange = filter.onchange = apply;
  for (const [name, dir] of [
    ["prevRisk", -1],
    ["nextRisk", 1],
  ]) {
    $("#" + name).onclick = () => {
      if (!filtered.length) return;
      const index = filtered.indexOf(selected);
      inspect(
        filtered[
          index < 0
            ? dir < 0
              ? filtered.length - 1
              : 0
            : (index + dir + filtered.length) % filtered.length
        ],
      );
    };
  }
  $("#inspectSeat").onclick = () =>
    inspect(seatIndex({ sectors }, $("#inspectCode").value));
  $("#inspectCode").onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      $("#inspectSeat").click();
    }
  };
  function overview() {
    selected = -1;
    $("#sightResult").textContent = $("#inspectCode").value = "";
    page();
  }
  return { update, reset, inspect, overview };
}
