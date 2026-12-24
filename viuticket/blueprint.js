import { rectangle, turnCorners, interpolate } from "./functions/drawing.js";
import { html } from "./display.js";
import { structureEditor } from "./structure-editor.js";

const $ = (s) => document.querySelector(s);
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const blank = () => ({ corners: null, elevation: 0, rise: 18 });

async function readFile(file, compress) {
  if (file.size > 12 * 1024 * 1024) throw Error("Use uma planta de até 12 MB.");
  let image;
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const { firstPage } = await import("./read-pdf.js");
    image = await firstPage(await file.arrayBuffer());
  } else {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
      throw Error("Escolha um PDF, JPG, PNG ou WebP.");
    image = await createImageBitmap(file);
  }
  try {
    return compress(image, true);
  } finally {
    image.close?.();
  }
}

export function blueprint({ refresh, request, compress }) {
  const canvas = $("#marks"),
    photo = $("#underlay"),
    file = $("#planFile");
  let drawing = null,
    bytes = null,
    busy = false,
    requestId = 0,
    names = [],
    part = 0,
    anchor,
    drag,
    undo = [];
  const status = (text) => ($("#planFileStatus").textContent = text);
  let pan = false;
  const structures = structureEditor({
    getDrawing: () => drawing,
    refresh,
    translate,
    selectTool: () => {
      anchor = drag = null;
      panMode(false);
      tools();
      paint();
    },
    remember: (action) => {
      undo.push(action);
      if (undo.length > 40) undo.shift();
    },
  });
  function panMode(value) {
    pan = value;
    canvas.classList.toggle("panning", value);
    $("#panSheet").setAttribute("aria-pressed", String(value));
    $("#panSheet").textContent = value ? "Voltar a marcar" : "Mover planta";
  }
  $("#panSheet").onclick = () => panMode(!pan);
  const corners = (which = part) =>
    which === 0 ? drawing.stage : drawing.areas[which - 1].corners;
  const set = (points) => {
    if (part === 0) drawing.stage = points;
    else drawing.areas[part - 1].corners = points;
  };
  function reset() {
    structures.reset();
    structures.setScale(1);
    requestId++;
    busy = false;
    drawing = bytes = drag = anchor = null;
    undo = [];
    part = 0;
    if (photo.src.startsWith("blob:")) URL.revokeObjectURL(photo.src);
    photo.removeAttribute("src");
    canvas.replaceChildren();
    file.value = "";
    $("#sheetZoom").value = "100";
    status("");
    $("#parts").replaceChildren();
    $("#rise").value = $("#elevation").value = "";
  }
  async function open(event) {
    reset();
    if (!event.drawing) return;
    drawing = structuredClone(event.drawing);
    drawing.obstacles ??= [];
    const id = requestId;
    status("Carregando planta…");
    try {
      const blob = await request("art/" + event.id + "/plan");
      if (id !== requestId) return;
      photo.src = URL.createObjectURL(blob);
      status("");
    } catch {
      if (id === requestId)
        status(
          "A imagem não carregou. Reabra o evento ou envie a planta novamente.",
        );
    }
  }
  $("#uploadPlan").onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;
    file.value = "";
    const id = ++requestId;
    busy = true;
    status("Preparando a planta…");
    try {
      const img = await readFile(selected, compress);
      if (id !== requestId) return;
      if (
        drawing &&
        !window.confirm(
          "Substituir a imagem de referência? As marcações serão ajustadas ao novo tamanho. Confira as posições antes de salvar.",
        )
      )
        return;
      const { width, height } = img;
      if (drawing) {
        const resize = (points) =>
          points?.map((p) => ({
            x: (p.x / drawing.width) * width,
            y: (p.y / drawing.height) * height,
          })) ?? null;
        drawing.stage = resize(drawing.stage);
        drawing.areas.forEach((a) => (a.corners = resize(a.corners)));
        for (const o of drawing.obstacles) {
          const [a, b] = resize([o, { x: o.endX ?? o.x, y: o.endY ?? o.y }]);
          Object.assign(o, a);
          if (o.kind === "wall") {
            o.endX = b.x;
            o.endY = b.y;
          }
        }
        Object.assign(drawing, { width, height });
      } else drawing = { width, height, stage: null, areas: [], obstacles: [] };
      structures.reset();
      if (photo.src.startsWith("blob:")) URL.revokeObjectURL(photo.src);
      bytes = img.bytes;
      photo.src = "data:image/jpeg;base64," + bytes;
      anchor = drag = null;
      undo = [];
      part = 0;
      $("#sheetZoom").value = "100";
      status("");
      refresh();
    } catch (err) {
      if (id === requestId)
        status(
          "Não foi possível ler a planta. " +
            (err.message || "Experimente outra imagem."),
        );
    } finally {
      if (id === requestId) {
        busy = false;
        if ($("#planFileStatus").textContent === "Preparando a planta…")
          status("");
      }
    }
  };
  $("#removePlan").onclick = () => {
    if (
      !window.confirm(
        "Retirar a planta e suas marcações deste cadastro? Ao salvar, o evento voltará ao mapa automático.",
      )
    )
      return;
    reset();
    refresh();
  };
  function sync(sectors) {
    $("#traceTools").hidden = !drawing;
    $("#autoStage").hidden = $("#autoHint").hidden = !!drawing;
    $("#uploadPlan").textContent = drawing
      ? "Trocar planta"
      : "Carregar planta";
    if (!drawing) return;
    if (drawing.areas.length !== sectors.length) {
      undo = [];
      while (drawing.areas.length < sectors.length) drawing.areas.push(blank());
      drawing.areas.length = sectors.length;
    }
    names = [
      "Palco",
      ...sectors.map((s, i) => i + 1 + " · " + (s.name || "Setor")),
    ];
    part = clamp(part, 0, sectors.length);
    const { width, height } = drawing;
    $("#sheet").style.aspectRatio = width + "/" + height;
    canvas.setAttribute("viewBox", `0 0 ${width} ${height}`);
    zoom();
    tools();
  }
  function reorder(i, j) {
    if (!drawing) return;
    undo = [];
    drag = anchor = null;
    const a = drawing.areas;
    if (j === undefined) {
      a.splice(i, 1);
      part = 0;
    } else {
      [a[i], a[j]] = [a[j], a[i]];
      part = j + 1;
    }
  }
  const hue = (i) => (i ? "var(--z" + (i - 1) + ")" : "var(--gold)");
  function tools() {
    $("#parts").innerHTML = names
      .map(
        (name, i) =>
          `<button type="button" data-part="${i}" style="--hue:${hue(i)}" aria-pressed="${!structures.active && part === i}">${corners(i) ? "✓ " : ""}${html(name)}</button>`,
      )
      .join("");
    const area = !structures.active && drawing.areas[part - 1];
    $("#tier").hidden = !area;
    for (const key of ["elevation", "rise"]) {
      const input = $("#" + key);
      input.disabled = !area;
      if (document.activeElement !== input) input.value = area?.[key] ?? "";
    }
    $("#changeFront").disabled = structures.active || !corners();
    $("#eraseMark").disabled = structures.active || (!corners() && !anchor);
    $("#undoMark").disabled = !undo.length && !anchor && !structures.pending;
    $("#traceHint").textContent = anchor
      ? "Toque no canto oposto para fechar a área."
      : corners()
        ? names[part] + " · Ajuste os cantos ou escolha outra área."
        : names[part] + " · Arraste na planta ou toque em dois cantos opostos.";
    structures.controls();
  }
  function choose(i) {
    structures.reset();
    panMode(false);
    part = i;
    anchor = drag = null;
    tools();
    paint();
  }
  $("#parts").onclick = (e) => {
    const b = e.target.closest("[data-part]");
    if (b) choose(Number(b.dataset.part));
  };
  for (const key of ["elevation", "rise"])
    $("#" + key).oninput = (e) => {
      if (!drawing || !part) return;
      drawing.areas[part - 1][key] = e.target.valueAsNumber;
      refresh();
    };
  function remember(previous = corners()) {
    undo.push({ part, points: previous });
    if (undo.length > 40) undo.shift();
  }
  $("#changeFront").onclick = () => {
    remember();
    set(turnCorners(corners()));
    refresh();
  };
  $("#eraseMark").onclick = () => {
    if (anchor) {
      choose(part);
      return;
    }
    remember();
    set(null);
    refresh();
  };
  $("#undoMark").onclick = () => {
    if (structures.pending) {
      structures.cancel();
      return;
    }
    if (anchor) {
      choose(part);
      return;
    }
    const item = undo.pop();
    if (!item) return;
    if (item.objects) {
      structures.restore(item);
      refresh();
      return;
    }
    structures.reset();
    part = item.part;
    set(item.points);
    refresh();
  };
  function zoom() {
    const k = Number($("#sheetZoom").value) / 100;
    $("#panSheet").hidden = k === 1;
    if (k === 1) panMode(false);
    $("#sheet").style.width =
      `min(${k * 100}%, ${(k * 60 * drawing.width) / drawing.height}vh)`;
    paint();
  }
  $("#sheetZoom").oninput = zoom;
  function paint() {
    if (!drawing) return;
    const unit = drawing.width / (canvas.getBoundingClientRect().width || 700);
    const grip = unit * 7;
    const order = names
      .map((_, i) => i)
      .filter((i) => i !== part)
      .concat(part);
    canvas.innerHTML =
      order
        .map((i) => {
          const points = corners(i);
          if (!points) return "";
          const [a, b] = points,
            center = interpolate(points, 0.5, 0.5);
          const active = !structures.active && i === part;
          const stroke = active ? 3 : 2;
          const handles = active
            ? points
                .map(
                  (p, j) =>
                    `<circle data-corner="${j}" cx="${p.x}" cy="${p.y}" r="${grip}" fill="white" stroke="#131b2e" stroke-width="${unit * 2}"/>`,
                )
                .join("")
            : "";
          return `<g data-area="${i}"><polygon points="${points.map((p) => p.x + "," + p.y).join(" ")}" fill="${hue(i)}" fill-opacity="${active ? 0.52 : 0.32}" stroke="${hue(i)}" stroke-width="${stroke * unit}"/><g pointer-events="none"><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#172035" stroke-width="${6 * unit}"/><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="white" stroke-width="${3 * unit}"/><text text-anchor="middle" x="${center.x}" y="${center.y}" dy=".34em" font-size="${13 * unit}" font-weight="800" fill="white" stroke="#11182b" stroke-width="${4 * unit}" paint-order="stroke">${i || "PALCO"}</text></g>${handles}</g>`;
        })
        .join("") +
      (anchor
        ? `<circle pointer-events="none" cx="${anchor.x}" cy="${anchor.y}" r="${grip}" fill="${hue(part)}" stroke="#0c1120" stroke-width="${unit * 2}"/>`
        : "") +
      structures.render(unit);
  }
  if (window.ResizeObserver) new window.ResizeObserver(paint).observe(canvas);
  function coords(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: clamp(
        ((e.clientX - r.left) * drawing.width) / r.width,
        0,
        drawing.width,
      ),
      y: clamp(
        ((e.clientY - r.top) * drawing.height) / r.height,
        0,
        drawing.height,
      ),
    };
  }
  function translate(points, x, y) {
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    const dx = clamp(x, -Math.min(...xs), drawing.width - Math.max(...xs)),
      dy = clamp(y, -Math.min(...ys), drawing.height - Math.max(...ys));
    return points.map((p) => ({
      x: clamp(p.x + dx, 0, drawing.width),
      y: clamp(p.y + dy, 0, drawing.height),
    }));
  }
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || drag || structures.dragging || !drawing) return;
    if (pan) {
      const box = $(".trace-scroll");
      drag = {
        id: e.pointerId,
        box,
        x: e.clientX + box.scrollLeft,
        y: e.clientY + box.scrollTop,
      };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (!anchor && structures.begin(e, coords(e))) {
      if (structures.dragging) canvas.setPointerCapture(e.pointerId);
      return;
    }
    const target = e.target.closest("[data-area]");
    const grip = e.target.getAttribute("data-corner");
    if (target && !anchor) choose(Number(target.dataset.area));
    else if (corners()) return;
    drag = {
      id: e.pointerId,
      start: anchor ?? coords(e),
      before: corners(),
      grip,
    };
    canvas.setPointerCapture(e.pointerId);
  };
  function move(e) {
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.box) {
      drag.box.scrollLeft = drag.x - e.clientX;
      drag.box.scrollTop = drag.y - e.clientY;
      return;
    }
    const cur = coords(e),
      { start, before, grip } = drag;
    const dx = cur.x - start.x,
      dy = cur.y - start.y;
    if (!before) {
      if (Math.abs(dx) < 2 || Math.abs(dy) < 2) {
        set(null);
        return;
      }
      set(rectangle(start, cur, part ? drawing.stage : null));
    } else if (grip !== null)
      set(before.map((p, i) => (i === Number(grip) ? cur : p)));
    else set(translate(before, dx, dy));
  }
  canvas.onpointermove = (e) => {
    if (structures.dragging) {
      structures.move(e, coords(e));
      paint();
      return;
    }
    if (drag) {
      move(e);
      if (!drag.box) paint();
    }
  };
  canvas.onpointercancel = (e) => {
    if (structures.dragging) {
      structures.finish(e, true);
      return;
    }
    if (drag?.id !== e.pointerId) return;
    if (!drag.box) set(drag.before);
    drag = null;
    paint();
  };
  canvas.onpointerup = (e) => {
    if (structures.dragging) {
      structures.move(e, coords(e));
      structures.finish(e);
      return;
    }
    if (drag?.id !== e.pointerId) return;
    move(e);
    if (drag.box) {
      drag = null;
      return;
    }
    const { before, start } = drag;
    drag = null;
    if (!corners()) {
      anchor = start;
      tools();
      paint();
      return;
    }
    anchor = null;
    if (JSON.stringify(before) !== JSON.stringify(corners())) remember(before);
    if (!before) {
      const next = names.findIndex((_, i) => !corners(i));
      if (next >= 0) part = next;
    }
    refresh();
  };
  canvas.onkeydown = (e) => {
    if (e.key === "Escape" && structures.active) {
      e.preventDefault();
      structures.cancel();
      return;
    }
    if (e.key === "Escape" && anchor) {
      e.preventDefault();
      choose(part);
      return;
    }
    const step = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[e.key];
    if (!step) return;
    if (structures.active) {
      e.preventDefault();
      structures.nudge(step);
      return;
    }
    if (!corners()) return;
    e.preventDefault();
    remember();
    const n = e.shiftKey ? 10 : 1;
    set(translate(corners(), step[0] * n, step[1] * n));
    refresh();
  };
  return {
    open,
    reset,
    sync,
    scale(pitch) {
      structures.setScale(pitch);
      paint();
    },
    reorder,
    get drawing() {
      return drawing;
    },
    get bytes() {
      return bytes;
    },
    get busy() {
      return busy || !!drag || structures.dragging || structures.pending;
    },
  };
}
