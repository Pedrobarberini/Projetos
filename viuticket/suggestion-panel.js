import { suggestSeats } from "./recommendations.js";
import { maxSeats } from "./functions/catalog.js";
import { html, money } from "./display.js";

const $ = (selector) => document.querySelector(selector);

function reason(items, seats, round) {
  const risks = items.filter((s) => s.severity);
  if (!risks.length) {
    const angle = Math.max(...items.map((s) => s.angle));
    const direction = round
      ? "Palco central"
      : angle < Math.PI / 8
        ? "Vista frontal"
        : angle > Math.PI / 2
          ? "Atrás do palco"
          : "Vista lateral";
    return direction + " · Sem obstrução prevista";
  }
  const causes = new Set();
  for (const s of risks) {
    for (const name of s.causes) causes.add(name);
    if (["partial", "center"].includes(s.publicView))
      causes.add("público à frente");
  }
  const severity = Math.max(...risks.map((s) => s.severity));
  const warning =
    severity === 3
      ? "Visão obstruída"
      : severity === 2
        ? "Centro do palco encoberto"
        : "Visão parcial";
  const names = [...causes];
  return (
    warning +
    " · " +
    names.slice(0, 3).join(", ") +
    (names.length > 3 ? " e mais" : "") +
    (items.length > 1 ? " · " + risks.map((s) => seats[s.i].id).join(", ") : "")
  );
}

export function suggestionPanel({
  modal,
  plan,
  seats,
  legacySeats,
  profile,
  prices,
  sectors,
  cart,
  unavailable,
  availability,
  refresh,
  settings,
  preview,
  select,
}) {
  modal(
    "Melhores lugares",
    `
    <section id="bestSeats">
      <p>Priorizamos a visão livre do palco e comparamos ângulo e distância. Grupos ficam juntos na mesma fileira, sem corredor.</p>
      <div class="suggest-fields">
        <label>Setor<select id="zone"><option value="-1">Todos os setores</option>${sectors.map((name, i) => `<option value="${i}">${name} · ${money(prices[i])}</option>`).join("")}</select></label>
        <label>Quantidade<select id="quantity">${Array.from({ length: maxSeats }, (_, i) => `<option>${i + 1}</option>`).join("")}</select></label>
      </div>
      <div class="suggest-prefs">
        <details id="suggestHeight"><summary id="heightSummary"></summary><div></div></details>
        <label><input type="checkbox" id="fullAudience">Simular lotação máxima</label>
      </div>
      <small id="searchInfo"></small>
      <p role="status" id="bestMessage"></p>
      <div id="suggestion" role="radiogroup" aria-label="Sugestões por visibilidade"></div>
      <div id="suggestActions" hidden>
        <div id="checkView">
          <select id="previewFrom" aria-label="Cadeira para conferir em 3D"></select>
          <button id="previewSuggestion">Ver palco em 3D</button>
        </div>
        ${cart.size ? "<small>Ao aceitar, você substitui a seleção atual.</small>" : ""}
        <button class="cta" id="acceptSuggestion">Selecionar no mapa</button>
      </div>
    </section>`,
  );
  const panel = $("#bestSeats"),
    dialog = $("dialog"),
    zone = $("#zone"),
    quantity = $("#quantity"),
    full = $("#fullAudience"),
    list = $("#suggestion"),
    actions = $("#suggestActions"),
    accept = $("#acceptSuggestion"),
    see = $("#previewSuggestion"),
    from = $("#previewFrom"),
    message = $("#bestMessage"),
    height = $("#suggestHeight");
  zone.value = String(settings.zone);
  quantity.value = String(settings.count);
  full.checked = settings.full;
  profile.attach($("#suggestHeight div"));
  let generation = 0,
    loading = true,
    results = [],
    chosen,
    stock;
  const open = () => panel.isConnected && dialog.open;
  function choose(index) {
    chosen = results[index];
    from.hidden = chosen.items.length === 1;
    from.innerHTML = chosen.items
      .map(
        (s) =>
          `<option value="${s.i}">Cadeira ${seats[s.i].id}${s.severity ? " ⚠" : ""}</option>`,
      )
      .join("");
    from.value = String(
      chosen.items.reduce((a, b) => (a.severity >= b.severity ? a : b)).i,
    );
  }
  list.onchange = (e) => choose(Number(e.target.value));
  function disable() {
    chosen = null;
    accept.disabled = see.disabled = actions.hidden = true;
    list.replaceChildren();
  }
  async function rank(notice = "") {
    if (!open()) return;
    const current = ++generation;
    const cancelled = () => current !== generation || !open();
    disable();
    $("#heightSummary").textContent = profile.label() + " · Ajustar";
    settings.zone = Number(zone.value);
    settings.count = Number(quantity.value);
    settings.full = full.checked;
    $("#searchInfo").textContent =
      (full.checked
        ? "Público simulado com lotação máxima."
        : "Público simulado nos lugares ocupados.") +
      (settings.count > 1 ? " Usamos a mesma altura para o grupo." : "") +
      (seats.length > 1000 ? " A simulação considera o público próximo." : "");
    message.textContent = "Conferindo disponibilidade e visibilidade…";
    if (loading || profile.loading()) return;
    stock = availability();
    if (!stock) {
      message.textContent =
        "Não foi possível atualizar os lugares. Feche e tente novamente no mapa.";
      return;
    }
    const progress = (done, total) => {
      if (!cancelled())
        message.textContent =
          "Comparando vistas · " + Math.round((100 * done) / total) + "%";
    };
    const next = await suggestSeats({
      ...settings,
      plan,
      seats,
      legacySeats,
      eye: profile.eye(),
      unavailable,
      cancelled,
      progress,
    });
    if (cancelled()) return;
    if (availability() !== stock) return rank("A disponibilidade mudou.");
    results = next;
    if (!results.length) {
      message.textContent =
        notice +
        " " +
        (settings.count > 1
          ? "Não há lugares juntos para essa quantidade. Tente outro setor ou reduza o grupo."
          : "Nenhum lugar livre nesta seleção. Tente outro setor.");
      return;
    }
    message.textContent = [
      notice,
      results[0].items.some((s) => s.severity)
        ? "Todas as opções têm alguma obstrução estimada. Confira a vista antes de escolher."
        : "",
    ]
      .filter(Boolean)
      .join(" ");
    list.innerHTML = results
      .map(({ items, zone }, k) => {
        const ids = items.map((s) => seats[s.i].id).join(", ");
        const halves = items.filter((s) => cart.get(s.i) === 0.5).length;
        const whole = items.length - halves;
        const types = [
          whole && (whole === 1 ? "1 inteira" : whole + " inteiras"),
          halves &&
            (halves === 1 ? "1 meia-entrada" : halves + " meias-entradas"),
        ]
          .filter(Boolean)
          .join(" + ");
        const cents = Math.round(prices[zone] * 100);
        const total =
          ((items.length - halves) * cents + halves * Math.round(cents / 2)) /
          100;
        return `<label class="recommendation">
        <input type="radio" name="recommended" value="${k}" ${k === 0 ? "checked" : ""}>
        <div><div class="rec-title"><strong>${ids}</strong><b>${money(total)}</b></div>
        <small>${sectors[zone]} · ${types}</small>
        <small class="${items.some((s) => s.severity) ? "rec-risk" : "rec-clear"}">${html(reason(items, seats, plan.round))}</small></div>
      </label>`;
      })
      .join("");
    choose(0);
    accept.disabled = see.disabled = actions.hidden = false;
  }
  async function apply(onlyPreview) {
    if (!chosen || accept.disabled || profile.loading()) return;
    const current = ++generation,
      group = chosen,
      seat = Number(from.value);
    accept.disabled = see.disabled = true;
    list.querySelectorAll("input").forEach((el) => (el.disabled = true));
    from.disabled = true;
    try {
      await refresh();
    } finally {
      from.disabled = false;
    }
    if (!open() || current !== generation) return;
    if (stock !== availability() || group.items.some((s) => unavailable(s.i))) {
      return rank("A ocupação mudou. Confira as novas sugestões.");
    }
    dialog.close();
    if (onlyPreview) preview(seat);
    else select(group.items.map((s) => s.i));
  }
  zone.onchange = quantity.onchange = full.onchange = () => rank();
  accept.onclick = () => apply(false);
  see.onclick = () => apply(true);
  rank();
  refresh().then(() => {
    loading = false;
    rank();
  });
  return () => {
    if (!open()) return;
    height.open = false;
    rank();
  };
}
