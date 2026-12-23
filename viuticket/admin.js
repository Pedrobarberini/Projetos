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
import { holdMinutes, seats } from "./functions/catalog.js";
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
 <div class="name"><b>${html(e.title)}</b><small>${schedule(e)} · ${html(e.venue)}</small></div>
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
        reference(o) + " " + o.ids.map((i) => seats[i].id).join(" "),
      ).includes(q),
  );
  $("#updated").textContent =
    `${list.length} de ${reservations.length} reservas · Últimas 200 · Atualizado em ${fmt(lastSync)} (Brasília)`;
  $("#orders").innerHTML =
    list
      .map((o) => {
        const grouped = o.event.sectors
          .map((s, z) => {
            const ids = o.ids.filter((i) => zoneFor(o.event, i) === z);
            return ids.length
              ? html(s.name) + " · " + ids.map((i) => seats[i].id).join(", ")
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
const letter = (n) => "ABCDEFGHIJKL"[n - 1];
function readZones() {
  return [...document.querySelectorAll(".zone")].map((row) => ({
    name: row.querySelector("input").value,
    end: Number(row.querySelector("select").value),
    cents: Math.round(row.querySelector('[type="number"]').valueAsNumber * 100),
  }));
}
function drawZones() {
  const rows = zones.map((zone, i) => {
    const from = (zones[i - 1]?.end ?? 0) + 1,
      last = i === zones.length - 1;
    const limit = last ? 12 : zones[i + 1].end - 1;
    return `<div class="zone" style="--z:var(--z${i})">
 <label>Setor ${i + 1}<input aria-label="Nome do setor ${i + 1}" maxlength="30" required value="${html(zone.name)}"></label>
 <label>De ${letter(from)} até<select aria-label="Última fileira do setor ${i + 1}" ${last ? "disabled" : ""}>${Array.from({ length: limit - from + 1 }, (_, j) => `<option value="${from + j}" ${from + j === zone.end ? "selected" : ""}>${letter(from + j)}</option>`).join("")}</select></label>
 <label>Inteira (R$)<input type="number" min="0" max="99999.99" step="0.01" required value="${Number.isFinite(zone.cents) ? (zone.cents / 100).toFixed(2) : ""}"></label>
 <button type="button" data-remove-zone="${i}" aria-label="Excluir setor ${i + 1}" ${zones.length === 1 ? "disabled" : ""}><i data-lucide="trash-2"></i></button>
 <small>${(zone.end - from + 1) * 20} lugares · Meia <b>${Number.isFinite(zone.cents) ? money(Math.round(zone.cents / 2) / 100) : "—"}</b></small></div>`;
  });
  $("#zones").innerHTML = rows.join("");
  document.querySelectorAll(".zone select").forEach((select, i) => {
    select.value = String(zones[i].end);
  });
  $("#strip").innerHTML = Array.from(
    { length: 12 },
    (_, i) =>
      `<b style="background:var(--z${zones.findIndex((z) => z.end > i)})">${letter(i + 1)}</b>`,
  ).join("");
  $("#add").disabled = zones.length === 6;
  icons();
}
$("#zones").onchange = (e) => {
  if (e.target.tagName === "SELECT") {
    zones = readZones();
    drawZones();
  }
};
$("#zones").oninput = (e) => {
  if (e.target.type === "number") {
    const cents = Math.round(e.target.valueAsNumber * 100);
    e.target.closest(".zone").querySelector("small b").textContent =
      Number.isFinite(cents) ? money(Math.round(cents / 2) / 100) : "—";
  }
};
$("#zones").onclick = (e) => {
  const b = e.target.closest("[data-remove-zone]");
  if (!b || zones.length <= 1) return;
  zones = readZones();
  zones.splice(Number(b.dataset.removeZone), 1);
  zones.at(-1).end = 12;
  drawZones();
};
$("#add").onclick = () => {
  zones = readZones();
  if (zones.length >= 6) return;
  const i = zones.findLastIndex((z, i) => z.end - (zones[i - 1]?.end ?? 0) > 1);
  const { end, cents } = zones[i];
  zones[i].end = Math.floor((end + (zones[i - 1]?.end ?? 0)) / 2);
  zones.splice(i + 1, 0, { name: "", end, cents });
  drawZones();
  document.querySelectorAll(".zone")[i + 1].querySelector("input").focus();
};
async function compress(file) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("Escolha um JPG, PNG ou WebP de até 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas"),
      ctx = canvas.getContext("2d");
    for (const width of [1600, 1280, 960, 720]) {
      const scale = Math.min(1, width / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const bytes = canvas.toDataURL("image/jpeg", 0.83).split(",")[1];
      if (bytes && bytes.length <= 420000) return bytes;
    }
    throw Error("A imagem é muito grande. Tente um arquivo menor.");
  } finally {
    bitmap.close();
  }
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
  zones = (e?.sectors ?? initial[0].sectors).map((s) => ({ ...s }));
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
  urls.forEach((url) => URL.revokeObjectURL(url));
  urls = [];
  $("#art").replaceChildren();
};
form.onsubmit = async (e) => {
  e.preventDefault();
  if (saving || processing || !user) return;
  const publish = e.submitter === $("#publish");
  const owner = user;
  try {
    const data = validateEvent({
      ...Object.fromEntries(new FormData(form)),
      sectors: readZones(),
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
      images,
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
