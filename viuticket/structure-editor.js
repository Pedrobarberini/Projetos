import { maxObstacles } from "./functions/drawing.js";
import { obstacleName } from "./sight.js";

const $ = (id) => document.getElementById(id);
const defaults = (kind) => ({
  kind,
  base: 0,
  height: kind === "wall" ? 3 : 5,
  size: kind === "wall" ? 20 : 60,
});
const fields = {
  size: "objectSize",
  height: "objectHeight",
  base: "objectBase",
};
const xmlPoints = (o) =>
  o.kind === "wall"
    ? [
        { x: o.x, y: o.y },
        { x: o.endX, y: o.endY },
      ]
    : [{ x: o.x, y: o.y }];

export function structureEditor({
  getDrawing,
  refresh,
  selectTool,
  remember,
  translate,
}) {
  let selected = -1,
    tool = "",
    first = null,
    pitch = 1,
    activeDrag = null;
  const items = () => getDrawing().obstacles;
  const current = () => items()[selected];
  function reset() {
    selected = -1;
    tool = "";
    first = activeDrag = null;
    $("deckHeight").disabled = true;
    for (const key of Object.values(fields)) $(key).disabled = true;
  }
  function edit(index, kind = "") {
    reset();
    selected = index;
    tool = kind || current()?.kind || "";
    selectTool();
  }
  $("addWall").onclick = () => edit(-1, "wall");
  $("addPillar").onclick = () => edit(-1, "pillar");
  $("stopStructure").onclick = () => edit(-1);
  $("deckHeight").oninput = (e) => {
    const n = e.target.valueAsNumber;
    if (Number.isFinite(n) && n >= 0 && n <= 30) {
      getDrawing().deck = n;
      refresh();
    }
  };
  $("structurePicker").onchange = (e) => edit(Number(e.target.value));
  function saveUndo() {
    remember({ objects: structuredClone(items()), selection: selected });
  }
  function restore(action) {
    getDrawing().obstacles = action.objects;
    edit(action.selection);
  }
  $("deleteStructure").onclick = () => {
    if (!current()) return;
    saveUndo();
    items().splice(selected, 1);
    reset();
    refresh();
  };
  for (const [key, id] of Object.entries(fields)) {
    $(id).oninput = (e) => {
      if (!current()) return;
      const n = e.target.valueAsNumber;
      if (
        Number.isFinite(n) &&
        e.target.validity.rangeUnderflow === false &&
        e.target.validity.rangeOverflow === false
      ) {
        current()[key] = n;
        refresh();
      }
    };
  }
  function controls() {
    const list = items();
    const deck = $("deckHeight");
    $("deckField").hidden = deck.disabled = !list.length;
    deck.required = !!list.length;
    if (document.activeElement !== deck)
      deck.value = String(getDrawing().deck ?? 1);
    const full = list.length >= maxObstacles;
    $("addPillar").disabled = $("addWall").disabled = full;
    $("addWall").setAttribute("aria-pressed", String(tool === "wall"));
    $("addPillar").setAttribute("aria-pressed", String(tool === "pillar"));
    $("structurePicker").innerHTML =
      `<option value="-1">Estruturas · ${list.length} de ${maxObstacles}</option>` +
      list
        .map((o, i) => `<option value="${i}">${obstacleName(o, i)}</option>`)
        .join("");
    $("structurePicker").value = String(selected);
    $("structurePicker").disabled = !list.length;
    $("stopStructure").hidden = !tool;
    $("structureFields").hidden = !current();
    $("sizeLabel").textContent =
      tool === "pillar" ? "Diâmetro (cm)" : "Espessura (cm)";
    for (const [key, id] of Object.entries(fields)) {
      const input = $(id);
      input.disabled = !current();
      input.required = !!current();
      if (document.activeElement !== input)
        input.value = current()?.[key] ?? "";
    }
    if (tool) {
      $("traceHint").textContent = first
        ? "Toque no final da parede."
        : current()
          ? obstacleName(current(), selected) +
            " · Arraste para mover ou ajuste as medidas acima."
          : tool === "wall"
            ? "Arraste entre as extremidades da parede ou toque em dois pontos."
            : "Toque no centro do pilar. Depois ajuste o diâmetro.";
    }
  }
  function render(unit) {
    const list = items();
    const mark = (o, i) => {
      const points = xmlPoints(o),
        wall = points.length === 2;
      const width = (pitch * o.size) / 100;
      const color = selected === i ? "#ffb673" : "#f38171";
      const end = (p, j) =>
        `<circle data-endpoint="${j}" cx="${p.x}" cy="${p.y}" r="${6.5 * unit}" fill="white" stroke="#743431" stroke-width="${2 * unit}"/>`;
      const shape = wall
        ? `<path d="M${o.x},${o.y}L${o.endX},${o.endY}" stroke="transparent" stroke-width="${Math.max(width, 18 * unit)}"/><path d="M${o.x},${o.y}L${o.endX},${o.endY}" stroke="#502b28" stroke-width="${width + 2 * unit}"/><path d="M${o.x},${o.y}L${o.endX},${o.endY}" stroke="${color}" stroke-width="${Math.max(width, unit)}"/>`
        : `<circle cx="${o.x}" cy="${o.y}" r="${Math.max(width / 2, 11 * unit)}" fill="transparent"/><circle cx="${o.x}" cy="${o.y}" r="${Math.max(width / 2, unit * 2)}" stroke="#502b28" fill="${color}" stroke-width="${unit * 1.5}"/>`;
      const center = wall
        ? { x: (o.x + o.endX) / 2, y: (o.y + o.endY) / 2 }
        : o;
      return `<g data-structure="${i}"><title>${obstacleName(o, i)}</title>${shape}<text x="${center.x}" y="${center.y - unit * 10}" text-anchor="middle" font-size="${unit * 12}" font-weight="800" fill="#fff" stroke="#592b25" stroke-width="${unit * 3}" paint-order="stroke" pointer-events="none">${wall ? "PAREDE" : "PILAR"} ${i + 1}</text>${i === selected && wall ? points.map(end).join("") : ""}</g>`;
    };
    return (
      list.map((o, i) => (i === selected ? "" : mark(o, i))).join("") +
      (current() ? mark(current(), selected) : "") +
      (activeDrag?.draft ? mark(activeDrag.draft, list.length) : "") +
      (first
        ? `<circle pointer-events="none" cx="${first.x}" cy="${first.y}" r="${unit * 6}" fill="#ff9e7f"/>`
        : "")
    );
  }
  function begin(e, p) {
    const hit = e.target.closest("[data-structure]");
    if (!tool && !hit) return false;
    if (hit && (!tool || current())) edit(Number(hit.dataset.structure));
    if (!current() && items().length >= maxObstacles) return true;
    if (!hit && current()) return true;
    const before = current();
    activeDrag = {
      id: e.pointerId,
      before,
      clientX: e.clientX,
      clientY: e.clientY,
      scale:
        getDrawing().width / ($("marks").getBoundingClientRect().width || 1),
      start: first ?? p,
      endpoint: e.target.getAttribute("data-endpoint"),
    };
    return true;
  }
  function move(e, p) {
    const d = activeDrag;
    if (d?.id !== e.pointerId) return;
    const { before, start, endpoint } = d;
    const dx = p.x - start.x,
      dy = p.y - start.y;
    if (!before) {
      if (tool === "pillar") d.draft = { ...defaults(tool), ...p };
      else
        d.draft =
          Math.hypot(dx, dy) < 1
            ? null
            : { ...defaults(tool), ...start, endX: p.x, endY: p.y };
      return;
    }
    let pts = xmlPoints(before);
    if (endpoint !== null) pts[Number(endpoint)] = p;
    // Os campos de edição podem deslocar a planta na primeira seleção.
    // Mova a peça só pelo deslocamento real do ponteiro na tela.
    else
      pts = translate(
        pts,
        (e.clientX - d.clientX) * d.scale,
        (e.clientY - d.clientY) * d.scale,
      );
    items()[selected] = {
      ...before,
      ...pts[0],
      ...(pts[1] ? { endX: pts[1].x, endY: pts[1].y } : {}),
    };
  }
  function finish(e, cancel = false) {
    const d = activeDrag;
    if (d?.id !== e.pointerId) return;
    activeDrag = null;
    if (d.before) {
      const after = current();
      items()[selected] = d.before;
      if (
        !cancel &&
        (after.kind === "pillar" ||
          Math.hypot(after.endX - after.x, after.endY - after.y) >= 1)
      ) {
        if (JSON.stringify(after) !== JSON.stringify(d.before)) saveUndo();
        items()[selected] = after;
      }
    } else if (!cancel && d.draft) {
      saveUndo();
      selected = items().length;
      items().push(d.draft);
      first = null;
    } else if (!cancel) first = d.start;
    refresh();
  }
  function nudge(step) {
    if (!current()) return;
    const [a, b] = translate(xmlPoints(current()), ...step);
    saveUndo();
    Object.assign(current(), a, b ? { endX: b.x, endY: b.y } : {});
    refresh();
  }
  return {
    controls,
    render,
    reset,
    begin,
    move,
    finish,
    restore,
    nudge,
    setScale(n) {
      pitch = n;
    },
    get active() {
      return !!tool;
    },
    get dragging() {
      return !!activeDrag;
    },
    get pending() {
      return !!first;
    },
    cancel() {
      edit(-1);
    },
  };
}
