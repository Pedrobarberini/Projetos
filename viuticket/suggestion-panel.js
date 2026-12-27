import { suggestSeats } from "./recommendations.js";
import { maxSeats } from "./functions/catalog.js";
import { html, money } from "./display.js";
import { minHeight, maxHeight, validHeight } from "./functions/height.js";
import { parseHeight } from "./viewer.js";
import { seatedEye } from "./audience.js";

const $ = (selector) => document.querySelector(selector);

function groupEditor(settings, profile, changed) {
  const block = $("#groupEditor"),
    fields = $("#members");
  const draft = (settings.members ??= []);
  const label = (i) => (i === 0 ? "Você" : "Pessoa " + (i + 1));
  function resize(count) {
    block.hidden = count === 1;
    $("#suggestHeight").hidden = !block.hidden;
    fields.replaceChildren();
    if (block.hidden) return;
    block.open = true;
    for (let i = 0; i < count; i++) {
      const row = document.createElement("div");
      row.className = "member-fields";
      row.innerHTML = `<b>${i + 1}</b>
        <input aria-label="Nome da pessoa ${i + 1}" placeholder="${label(i)}" maxlength="28" autocomplete="off">
        <input aria-label="Altura da pessoa ${i + 1}" aria-describedby="groupHelp groupError" placeholder="Padrão" inputmode="decimal" maxlength="8" autocomplete="off">`;
      const member = (draft[i] ??= {});
      const [name, height] = row.querySelectorAll("input");
      name.value = member.name ?? "";
      height.value = member.height ?? "";
      name.oninput = () => {
        member.name = name.value;
        changed(false);
      };
      height.oninput = () => {
        member.height = height.value;
        changed(true);
      };
      fields.appendChild(row);
    }
  }
  function read() {
    const members = [];
    let error = "";
    for (const [i, row] of Array.from(fields.children).entries()) {
      const [name, height] = row.querySelectorAll("input");
      if (draft[i].height == null)
        height.value = i === 0 ? (profile.height() ?? "") : "";
      const cm = height.value.trim() ? parseHeight(height.value) : null;
      const invalid = cm !== null && !validHeight(cm);
      height.setAttribute("aria-invalid", String(invalid));
      if (invalid && !error)
        error = `Pessoa ${i + 1} · Informe uma altura de ${minHeight} a ${maxHeight} cm.`;
      members.push({
        name: name.value.trim() || label(i),
        eye: seatedEye(cm),
        cm,
      });
    }
    $("#groupError").textContent = error;
    if (error) {
      block.open = true;
      return null;
    }
    const names = members.map((m) => m.name.toLocaleLowerCase("pt-BR"));
    members.forEach((person, i) => {
      if (names.indexOf(names[i]) !== names.lastIndexOf(names[i]))
        person.name += " (" + (i + 1) + ")";
      person.height = person.cm ? person.cm + " cm" : "Altura padrão";
      person.label = person.name + " · " + person.height;
    });
    return members;
  }
  return { resize, read };
}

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
      <details id="groupEditor" hidden>
        <summary>Alturas do grupo</summary>
        <small id="groupHelp">Digite 165 ou 1,65 para indicar a altura. Em branco, usamos a altura padrão. Os dados do grupo ficam só nesta página.</small>
        <div class="member-fields member-head" aria-hidden="true"><b></b>Nome (opcional)<b>Altura</b></div>
        <div id="members"></div>
        <small id="groupError" role="alert"></small>
      </details>
      <div class="suggest-prefs">
        <details id="suggestHeight"><summary id="heightSummary"></summary><div></div></details>
        <label><input type="checkbox" id="fullAudience">Simular lotação máxima</label>
      </div>
      <small id="searchInfo"></small>
      <p role="status" id="bestMessage"></p>
      <div id="suggestion" role="radiogroup" aria-label="Sugestões por visibilidade"></div>
      <div id="suggestActions" hidden>
        <div id="seating" hidden><h3>Quem senta onde</h3><div id="assignments" aria-live="polite"></div></div>
        <button id="previewSuggestion">Ver palco em 3D</button>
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
    assignments = $("#assignments"),
    message = $("#bestMessage"),
    height = $("#suggestHeight");
  zone.value = String(settings.zone);
  quantity.value = String(settings.count);
  full.checked = settings.full;
  profile.attach($("#suggestHeight div"));
  let generation = 0,
    loading = true,
    results = [],
    members = [],
    timer,
    chosen,
    stock;
  const open = () => panel.isConnected && dialog.open;
  const editor = groupEditor(settings, profile, (geometryChanged) => {
    if (geometryChanged) settings.preferred = null;
    if (!geometryChanged && chosen && !accept.disabled) {
      members = editor.read();
      showAssignment();
      return;
    }
    generation++;
    disable();
    clearTimeout(timer);
    message.textContent = "";
    if (editor.read()) timer = setTimeout(rank, 220);
  });
  editor.resize(settings.count);
  function showAssignment() {
    const group = chosen.items.length > 1;
    see.hidden = group;
    $("#seating").hidden = !group;
    if (!group) return;
    assignments.innerHTML = chosen.items
      .map((s) => {
        const person = members[s.member];
        const code = seats[s.i].id;
        return `<button type="button" data-preview="${s.i}" aria-label="Ver palco em 3D de ${html(person.label)} na cadeira ${code}">
        <b>${code}</b><div><strong>${html(person.name)}</strong>
        <small>${person.height}</small>
        ${s.severity ? `<small class="rec-risk">${html(reason([s], seats, plan.round))}</small>` : ""}</div>
        <span>Ver 3D</span></button>`;
      })
      .join("");
  }
  function choose(index) {
    chosen = results[index];
    showAssignment();
  }
  list.onchange = (e) => {
    choose(Number(e.target.value));
    settings.preferred = chosen.items[0].i;
  };
  function disable() {
    chosen = null;
    accept.disabled = see.disabled = actions.hidden = true;
    list.replaceChildren();
  }
  async function rank(notice = "") {
    if (!open()) return;
    clearTimeout(timer);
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
      (seats.length > 1000 ? " A simulação considera o público próximo." : "");
    members = editor.read();
    if (!members) {
      message.textContent = "";
      return;
    }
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
      eyes: members.length ? members.map((m) => m.eye) : null,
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
    const preferred = Math.max(
      0,
      results.findIndex((g) => g.items[0].i === settings.preferred),
    );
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
        <input type="radio" name="recommended" value="${k}" ${k === preferred ? "checked" : ""}>
        <div><div class="rec-title"><strong>${ids}</strong><b>${money(total)}</b></div>
        <small>${sectors[zone]} · ${types}</small>
        <small class="${items.some((s) => s.severity) ? "rec-risk" : "rec-clear"}">${html(reason(items, seats, plan.round))}</small></div>
      </label>`;
      })
      .join("");
    choose(preferred);
    accept.disabled = see.disabled = actions.hidden = false;
  }
  async function apply(seat) {
    if (!chosen || accept.disabled || profile.loading()) return;
    const current = ++generation,
      group = chosen;
    accept.disabled = see.disabled = true;
    panel
      .querySelectorAll("#suggestion input, #assignments button")
      .forEach((el) => (el.disabled = true));
    await refresh();
    if (!open() || current !== generation) return;
    if (stock !== availability() || group.items.some((s) => unavailable(s.i))) {
      settings.preferred = null;
      return rank("A ocupação mudou. Confira as novas sugestões.");
    }
    const people = new Map();
    settings.preferred = group.items[0].i;
    if (members.length)
      for (const s of group.items) people.set(s.i, members[s.member]);
    dialog.close();
    if (seat != null) preview(seat, people);
    else
      select(
        group.items.map((s) => s.i),
        people,
      );
  }
  quantity.onchange = () => {
    editor.resize(Number(quantity.value));
    settings.preferred = null;
    rank();
  };
  zone.onchange = full.onchange = () => {
    settings.preferred = null;
    rank();
  };
  accept.onclick = () => apply();
  see.onclick = () => apply(chosen.items[0].i);
  assignments.onclick = (e) => {
    const button = e.target.closest("button[data-preview]");
    if (button) apply(Number(button.dataset.preview));
  };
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
