import "@fontsource-variable/manrope";
import "./admin.css";
import {
  createIcons,
  Plus,
  ArrowUpRight,
  LockKeyhole,
  CalendarDays,
  Ticket,
  Armchair,
  RefreshCw,
  Search,
  X,
  Pencil,
  ImagePlus,
  Trash2,
} from "lucide";
import {
  initial,
  validateEvent,
  eventTime,
  zoneFor,
} from "./functions/program.js";
import { holdMinutes } from "./functions/catalog.js";
import {
  seatName,
  capacity,
  sections,
  sides,
  sideNames,
  rowLabel,
  validateLayout,
} from "./functions/layout.js";
import { makePlan, frame, floorSVG, orderSight } from "./floor.js";
import { blueprint } from "./blueprint.js";
import { modelPreview } from "./model-preview.js";
import {
  html,
  money,
  schedule,
  reference,
  defaultCover,
  defaultBanner,
  withArt,
} from "./display.js";

const $ = (s) => document.querySelector(s);
const icons = () =>
  createIcons({
    icons: {
      Plus,
      ArrowUpRight,
      LockKeyhole,
      CalendarDays,
      Ticket,
      Armchair,
      RefreshCw,
      Search,
      X,
      Pencil,
      ImagePlus,
      Trash2,
    },
  });
const editor = $("#editor"),
  form = $("#eventForm");
let auth,
  user = null,
  events = [],
  reservations = [],
  lastSync,
  loading = false,
  saving = false,
  requestVersion = 0;
let serverOffset = 0;
const now = () => Date.now() + serverOffset;
const live = (e) => e.published && eventTime(e) > now();
const until = (o) => o.createdAt + holdMinutes * 60000;
const active = (o) => until(o) > now();
const fmt = (t) =>
  new Date(t).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const clean = (s) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
async function request(path, body) {
  const owner = user;
  const token = await owner.getIdToken();
  const res = await fetch("/api/admin/" + path, {
    headers: {
      Authorization: "Bearer " + token,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (owner !== user) throw Error("A conta mudou.");
  if (!res.ok) {
    const err = new Error(
      (await res.json().catch(() => null))?.message ||
        "Não foi possível carregar os dados.",
    );
    err.status = res.status;
    throw err;
  }
  const date = Date.parse(res.headers.get("Date"));
  if (Number.isFinite(date)) serverOffset = date - Date.now();
  return path.startsWith("art/") ? res.blob() : res.json();
}
function gate(message, retry = false) {
  $("#workspace").hidden = true;
  $("#gate").hidden = false;
  $("#gateText").textContent = message;
  $("#login").hidden = !!user || !auth;
  $("#exit").hidden = !user;
  $("#retryAdmin").hidden = !retry;
}
function session(next) {
  requestVersion++;
  loading = false;
  user = next;
  if (editor.open) editor.close();
  events = [];
  reservations = [];
  lastSync = null;
  for (const id of ["events", "orders", "eventFilter", "zones", "art"])
    $("#" + id).replaceChildren();
  form.reset();
  gate(
    user
      ? "Conferindo o acesso…"
      : "Entre com a conta Google autorizada para gerenciar os eventos e as reservas.",
  );
  if (user) refresh();
}
async function boot() {
  icons();
  if (!import.meta.env?.VITE_FIREBASE_AUTH)
    return gate(
      "O painel está disponível apenas no site conectado ao Firebase.",
    );
  try {
    const { startAuth } = await import("./auth.js");
    auth = await startAuth((next) => {
      if (auth && next?.uid !== user?.uid) session(next);
    });
    $("#login").innerHTML =
      `<img src="${auth.logo}" alt="">Entrar com o Google`;
    session(auth.current());
  } catch {
    gate("O login não carregou. Verifique a conexão e tente novamente.", true);
  }
}
$("#login").onclick = async () => {
  $("#login").disabled = true;
  try {
    await auth.login();
    if (auth.current()?.uid !== user?.uid) session(auth.current());
  } catch {
    gate(
      "Não foi possível entrar. Confira o pop-up do Google e tente novamente.",
    );
  } finally {
    $("#login").disabled = false;
  }
};
$("#exit").onclick = async () => {
  try {
    await auth.logout();
    if (user) session(null);
  } catch {
    gate("Não foi possível sair. Tente novamente.", true);
  }
};
$("#retryAdmin").onclick = () => location.reload();
async function refresh() {
  if (!user || loading || saving) return;
  const version = ++requestVersion;
  loading = true;
  $("#refresh").disabled = true;
  try {
    const [list, report] = await Promise.all([
      request("events"),
      request("reservations"),
    ]);
    if (version !== requestVersion) return;
    events = list;
    reservations = report;
    lastSync = now();
    $("#gate").hidden = true;
    $("#workspace").hidden = false;
    $("#exit").hidden = false;
    $("#message").textContent = "";
    draw();
  } catch (err) {
    if (version !== requestVersion) return;
    if (err.status === 403 || err.status === 401)
      gate(
        "Esta conta não tem acesso ao painel. Saia e entre com a conta autorizada.",
      );
    else if (!lastSync)
      gate("Não foi possível consultar o painel. Tente novamente.", true);
    else
      $("#message").textContent =
        "Falha na atualização. Os dados exibidos são da última consulta.";
  } finally {
    if (version === requestVersion) {
      loading = false;
      $("#refresh").disabled = false;
    }
  }
}
$("#refresh").onclick = refresh;
function tab(report) {
  $("#listing").hidden = report;
  $("#report").hidden = !report;
  $("#ordersTab").setAttribute("aria-pressed", String(report));
  $("#eventsTab").setAttribute("aria-pressed", String(!report));
  if (report) drawReport();
}
$("#ordersTab").onclick = () => tab(true);
$("#eventsTab").onclick = () => tab(false);
function draw() {
  const filter = $("#eventFilter"),
    value = filter.value;
  filter.innerHTML =
    '<option value="">Todos os eventos</option>' +
    events
      .map((e) => `<option value="${e.id}">${html(e.title)}</option>`)
      .join("");
  filter.value = value;
  drawEvents();
  drawReport();
}
function drawEvents() {
  const q = clean($("#query").value);
  const list = events
    .filter((e) =>
      clean([e.title, e.venue, e.city, e.genre].join(" ")).includes(q),
    )
    .sort((a, b) => a.start.localeCompare(b.start));
  $("#events").innerHTML =
    list
      .map((e) => {
        const count = reservations
          .filter((o) => o.show === e.id && active(o))
          .reduce((v, o) => v + o.ids.length, 0);
        return `<article>
 ${live(e) ? `<img loading="lazy" alt="" src="${withArt(e).cover}">` : '<div class="placeholder"><i data-lucide="calendar-days"></i></div>'}
 <div class="name"><b>${html(e.title)}</b><small>${schedule(e)} · ${html(e.venue)} · ${capacity(e).toLocaleString("pt-BR")} lugares</small></div>
 <span class="status ${live(e) ? "on" : ""}">${live(e) ? "Publicado" : e.published ? "Encerrado" : "Rascunho"}</span>
 <button data-orders="${e.id}">${count} ${count === 1 ? "lugar reservado" : "lugares reservados"}</button>
 <button data-edit="${e.id}" aria-label="Editar ${html(e.title)}"><i data-lucide="pencil"></i>Editar</button></article>`;
      })
      .join("") || "<p>Nenhum evento encontrado.</p>";
  icons();
}
$("#query").oninput = drawEvents;
$("#events").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.edit !== undefined)
    openEditor(events.find((item) => item.id === Number(b.dataset.edit)));
  else {
    $("#eventFilter").value = b.dataset.orders;
    $("#code").value = $("#statusFilter").value = "";
    tab(true);
  }
};
function drawReport() {
  const activeOrders = reservations.filter(active);
  $("#published").textContent = events.filter(live).length;
  $("#active").textContent = activeOrders.length;
  $("#taken").textContent = activeOrders.reduce(
    (sum, o) => sum + o.ids.length,
    0,
  );
  const id = $("#eventFilter").value,
    state = $("#statusFilter").value,
    q = clean($("#code").value);
  const list = reservations.filter(
    (o) =>
      (!id || o.show === Number(id)) &&
      (!state || active(o) === (state === "active")) &&
      clean(
        reference(o) + " " + o.ids.map((i) => seatName(o.event, i)).join(" "),
      ).includes(q),
  );
  $("#updated").textContent =
    `${list.length} de ${reservations.length} reservas · Últimas 200 · Atualizado em ${fmt(lastSync)} (Brasília)`;
  $("#orders").innerHTML =
    list
      .map((o) => {
        const warning = orderSight(o.event);
        const grouped = o.event.sectors
          .map((s, z) => {
            const ids = o.ids.filter((i) => zoneFor(o.event, i) === z);
            return ids.length
              ? html(s.name) +
                  " · " +
                  ids
                    .map((i) =>
                      [seatName(o.event, i), warning(i)]
                        .filter(Boolean)
                        .join(" · "),
                    )
                    .join(", ")
              : "";
          })
          .filter(Boolean);
        return `<article><div><b>${reference(o)}</b><small>${fmt(o.createdAt)}</small></div><div class="name"><b>${html(o.event.title)}</b><small>${grouped.join("<br>")}</small></div><div>${money(o.total)}<small>Simulado</small></div><span class="status ${active(o) ? "on" : ""}">${active(o) ? "Até " + fmt(until(o)).slice(-8) : "Encerrada"}</span></article>`;
      })
      .join("") || "<p>Nenhuma reserva para os filtros atuais.</p>";
}
for (const id of ["eventFilter", "statusFilter", "code"])
  $("#" + id).oninput = drawReport;
window.setInterval(() => {
  if (!document.hidden && !$("#workspace").hidden && !editor.open) refresh();
}, 30000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("#workspace").hidden && !editor.open) refresh();
});
let editing,
  zones,
  images,
  processing = 0,
  urls = [];
const feedback = (text) => ($("#feedback").textContent = text);
const sheet = blueprint({ refresh: preview, request, compress: encodeImage });
const modelView = modelPreview();
function readZones() {
  return [...document.querySelectorAll(".zone")].map((el) => ({
    name: el.querySelector(".zoneName").value,
    cents: Math.round(el.querySelector(".zonePrice").valueAsNumber * 100),
    rows: el.querySelector(".zoneRows").valueAsNumber,
    columns: el.querySelector(".zoneColumns").valueAsNumber,
    side: el.querySelector("select").value,
  }));
}
function readPlan() {
  return {
    stage: sheet.drawing ? "top" : $("#stagePosition").value,
    offset: sheet.drawing ? 0 : Number($("#stageOffset").value),
    drawing: sheet.drawing,
    sectors: readZones(),
  };
}
function preview() {
  const model = readPlan(),
    arena = !model.drawing && model.stage === "center";
  sheet.sync(model.sectors);
  $("#traceAlert").hidden = true;
  $("#offsetField").hidden = arena;
  $("#arenaNote").hidden = !arena;
  const direction = {
    top: ["esquerda", "direita"],
    bottom: ["direita", "esquerda"],
    right: ["cima", "baixo"],
    left: ["baixo", "cima"],
  }[model.stage];
  $("#offsetLabel").textContent =
    !arena && model.offset
      ? Math.abs(model.offset) + "% para " + direction[Number(model.offset > 0)]
      : "centralizado";
  const nodes = [...document.querySelectorAll(".zone")];
  nodes.forEach((el) => (el.querySelector(".zoneSide").hidden = !arena));
  try {
    validateLayout({ ...model, drawing: null });
    const fmt = (n) => n.toLocaleString("pt-BR");
    const plan = makePlan({ ...model, drawing: null });
    const colors = plan.blocks.map((b) => "var(--z" + b.zone + ")");
    $("#capacity").textContent =
      fmt(plan.count) + (plan.count === 1 ? " lugar" : " lugares");
    let active = plan;
    try {
      if (model.drawing) {
        validateLayout(model);
        active = makePlan(model);
        sheet.scale(active.pitch);
      }
      $("#planDrawing").innerHTML = floorSVG(
        active,
        frame(active, 2.15),
        colors,
      );
      modelView.update(model.drawing ? active : null, model.sectors);
    } catch (err) {
      modelView.update(null);
      $("#planDrawing").hidden = true;
      $("#traceAlert").textContent = err.message;
      $("#traceAlert").hidden = false;
    }
    $("#planLegend").innerHTML = plan.blocks
      .map((b) => {
        const s = model.sectors[b.zone];
        const range =
          rowLabel(b.first) +
          (b.rows > 1 ? " – " + rowLabel(b.first + b.rows - 1) : "");
        nodes[b.zone].querySelector("small").textContent =
          "Fileiras " +
          range +
          " · " +
          fmt(b.count) +
          " lugares · Meia " +
          (Number.isFinite(s.cents)
            ? money(Math.round(s.cents / 2) / 100)
            : "—");
        return `<span style="--z:${colors[b.zone]}"><b>${b.zone + 1}</b>${html(s.name || "Setor " + (b.zone + 1))} · ${fmt(b.count)}</span>`;
      })
      .join("");
  } catch (err) {
    modelView.update(null);
    $("#capacity").textContent = "Confira as quantidades";
    $("#planDrawing").textContent = err.message;
    $("#planLegend").textContent = "";
    nodes.forEach((el) => (el.querySelector("small").textContent = ""));
  }
}
function drawZones() {
  $("#zones").innerHTML = zones
    .map(
      (z, i) => `<div class="zone" style="--z:var(--z${i})">
 <label>Setor ${i + 1}<input class="zoneName" maxlength="30" required value="${html(z.name)}"></label>
 <label>Inteira (R$)<input class="zonePrice" type="number" min="0" max="99999.99" step="0.01" required value="${Number.isFinite(z.cents) ? (z.cents / 100).toFixed(2) : ""}"></label>
 <label>Fileiras<input class="zoneRows" type="number" min="1" max="1000" required value="${z.rows}"></label>
 <label>Cadeiras / fileira<input class="zoneColumns" type="number" min="1" max="1000" required value="${z.columns}"></label>
 <label class="zoneSide">Lado do palco<select>${sides.map((side) => `<option value="${side}">${sideNames[side]}</option>`).join("")}</select></label>
 <small></small><div class="zone-actions">
 <button type="button" data-step="-1" aria-label="Subir setor ${i + 1}" ${i === 0 ? "disabled" : ""}>↑</button>
 <button type="button" data-step="1" aria-label="Descer setor ${i + 1}" ${i === zones.length - 1 ? "disabled" : ""}>↓</button>
 <button type="button" data-remove-zone="${i}" aria-label="Excluir setor ${i + 1}" ${zones.length === 1 ? "disabled" : ""}><i data-lucide="trash-2"></i></button></div></div>`,
    )
    .join("");
  document
    .querySelectorAll(".zone select")
    .forEach((el, i) => (el.value = zones[i].side));
  $("#add").disabled = zones.length >= 6;
  icons();
  preview();
}
$("#stagePosition").onchange =
  $("#stageOffset").oninput =
  $("#zones").oninput =
    preview;
$("#zones").onclick = (e) => {
  const button = e.target.closest("button");
  if (!button || button.disabled) return;
  const i = [...document.querySelectorAll(".zone")].indexOf(
    button.closest(".zone"),
  );
  zones = readZones();
  if (button.hasAttribute("data-remove-zone")) {
    sheet.reorder(i);
    zones.splice(i, 1);
  } else {
    const j = i + Number(button.dataset.step);
    sheet.reorder(i, j);
    [zones[i], zones[j]] = [zones[j], zones[i]];
  }
  drawZones();
};
$("#add").onclick = () => {
  zones = readZones();
  if (zones.length >= 6) return;
  const { rows, columns, cents } = zones.at(-1);
  zones.push({ name: "", rows, columns, cents, side: sides[zones.length % 4] });
  drawZones();
  document.querySelectorAll(".zoneName")[zones.length - 1].focus();
};
async function compress(file) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("Escolha um JPG, PNG ou WebP de até 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    return encodeImage(bitmap);
  } finally {
    bitmap.close();
  }
}
function encodeImage(bitmap, isPlan = false) {
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d");
  for (const width of isPlan
    ? [2200, 1900, 1600, 1280, 960]
    : [1600, 1280, 960, 720]) {
    const scale = Math.min(1, width / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    if (isPlan) {
      if (Math.min(canvas.width, canvas.height) < 32)
        throw Error("Imagem muito pequena ou estreita.");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const bytes = canvas.toDataURL("image/jpeg", 0.83).split(",")[1];
    if (bytes && bytes.length <= (isPlan ? 900000 : 420000))
      return isPlan
        ? { bytes, width: canvas.width, height: canvas.height }
        : bytes;
  }
  throw Error("A imagem é muito grande. Tente um arquivo menor.");
}
function picture(event, kind) {
  const input = $("#" + kind),
    img = $("#preview-" + kind);
  if (event[kind]) {
    request("art/" + event.id + "/" + kind)
      .then((blob) => {
        if (!input.isConnected || images[kind]) return;
        const url = URL.createObjectURL(blob);
        urls.push(url);
        img.src = url;
      })
      .catch(() => {
        if (input.isConnected) img.alt = "Prévia indisponível";
      });
  } else if (initial[event.id])
    img.src = (kind === "cover" ? defaultCover : defaultBanner)(event.id);
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    processing++;
    input.disabled = true;
    feedback("Preparando imagem…");
    try {
      const bytes = await compress(file);
      if (!input.isConnected) return;
      images[kind] = bytes;
      img.src = "data:image/jpeg;base64," + bytes;
      feedback("");
    } catch (err) {
      if (input.isConnected) {
        input.value = "";
        feedback(err.message);
      }
    } finally {
      processing--;
      input.disabled = false;
    }
  };
}
function openEditor(e) {
  editing = e ?? { id: null, revision: 0, published: false };
  images = {};
  form.reset();
  feedback("");
  $("#editorTitle").textContent = e ? "Editar evento" : "Novo evento";
  $("#draft").textContent = e?.published
    ? "Retirar do site e salvar rascunho"
    : "Salvar rascunho";
  $("#publish").textContent = e?.published
    ? "Salvar alterações"
    : "Publicar evento";
  for (const key of ["title", "start", "genre", "venue", "city", "about"])
    form.elements.namedItem(key).value = e?.[key] ?? "";
  const source = e ?? initial[0];
  modelView.reset();
  sheet.open(source);
  $("#stagePosition").value = source.stage ?? "top";
  $("#stageOffset").value = String(source.offset ?? 0);
  zones = sections(source).map(({ zone, rows, columns, side }) => ({
    ...source.sectors[zone],
    rows,
    columns,
    side,
  }));
  drawZones();
  $("#art").innerHTML = ["cover", "banner"]
    .map(
      (kind) => `<label class="upload"><img id="preview-${kind}" alt="">
 <span><i data-lucide="image-plus"></i>${kind === "cover" ? "Capa" : "Banner opcional"}</span>
 <input id="${kind}" type="file" accept="image/jpeg,image/png,image/webp"></label>`,
    )
    .join("");
  for (const kind of ["cover", "banner"]) picture(editing, kind);
  icons();
  editor.showModal();
  editor.scrollTop = 0;
}
$("#create").onclick = () => openEditor();
$("#dismiss").onclick = () => editor.close();
editor.oncancel = (e) => {
  if (saving) e.preventDefault();
};
editor.onclose = () => {
  sheet.reset();
  modelView.reset();
  urls.forEach((url) => URL.revokeObjectURL(url));
  urls = [];
  $("#art").replaceChildren();
};
form.onsubmit = async (e) => {
  e.preventDefault();
  if (saving || processing || !user) return;
  if (sheet.busy)
    return feedback("Aguarde a leitura da planta e conclua a marcação.");
  const publish = e.submitter === $("#publish");
  const owner = user;
  try {
    const data = validateEvent({
      ...Object.fromEntries(new FormData(form)),
      ...readPlan(),
      published: publish,
    });
    if (publish && !initial[editing.id] && !editing.cover && !images.cover)
      throw Error("Adicione uma imagem de capa para publicar.");
    if (publish && eventTime(data) <= now())
      throw Error("Para publicar, informe uma data futura.");
    if (
      !publish &&
      editing.published &&
      !window.confirm(
        "Retirar este evento da agenda pública? As reservas existentes serão preservadas.",
      )
    )
      return;
    saving = true;
    requestVersion++;
    loading = false;
    $("#publish").disabled =
      $("#draft").disabled =
      $("#dismiss").disabled =
        true;
    feedback("Salvando evento…");
    const saved = await request("events", {
      ...data,
      id: editing.id,
      revision: editing.revision,
      images: sheet.bytes ? { ...images, plan: sheet.bytes } : images,
    });
    if (owner !== user) return;
    events = events.filter((event) => event.id !== saved.id).concat(saved);
    $("#query").value = "";
    editor.close();
    tab(false);
    draw();
    $("#message").textContent =
      saved.title +
      (publish ? " publicado na agenda." : " salvo como rascunho.");
  } catch (err) {
    feedback(err.message || "Falha ao salvar o evento.");
  } finally {
    saving = false;
    $("#refresh").disabled =
      $("#publish").disabled =
      $("#draft").disabled =
      $("#dismiss").disabled =
        false;
  }
};
boot();
