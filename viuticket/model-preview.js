import { createArenaView } from "./arena-view.js";
import { makeSeats, middleSeat } from "./floor.js";
import { html } from "./display.js";
import { sightPanel } from "./sight-panel.js";

const $ = (s) => document.querySelector(s);
const colors = [
  [186, 169, 247],
  [129, 182, 231],
  [82, 192, 171],
  [240, 140, 157],
  [209, 220, 107],
  [114, 212, 223],
  [234, 198, 143],
  [73, 78, 101],
];
export function modelPreview() {
  const canvas = $("#model"),
    picker = $("#viewFrom");
  let plan,
    view,
    three = true,
    turn = 0,
    tilt = 0,
    timer,
    drag,
    renderFrame;
  const cart = new Map();
  let seats, fromSeat;
  const getSeats = () => (seats ??= makeSeats(plan));
  const sight = sightPanel({
    getSeats,
    look(i) {
      fromSeat = i;
      turn = tilt = 0;
      picker.value = "-2";
      mode(true);
      draw();
    },
  });
  function draw() {
    if (!plan || !three || !canvas.clientWidth || !$("#editor").open) return;
    if (!view) {
      view = createArenaView(plan);
      view.update(getSeats(), cart, () => false, colors);
    }
    const zone = Number(picker.value);
    const seat =
      zone === -2 ? fromSeat : middleSeat(plan.blocks[zone] ?? plan.blocks[0]);
    view.draw(canvas, seat, cart, zone === -1, turn, tilt, false, !!drag);
  }
  function mode(value) {
    three = value;
    $("#see3d").setAttribute("aria-pressed", String(three));
    $("#see2d").setAttribute("aria-pressed", String(!three));
    $("#preview3d").hidden = picker.hidden = !three || !plan;
    $("#planDrawing").hidden = !!plan && three;
    clearTimeout(timer);
    if (three && plan) timer = setTimeout(draw, 120);
  }
  function reset() {
    sight.reset();
    seats = fromSeat = null;
    plan = view = drag = null;
    turn = tilt = 0;
    three = true;
    clearTimeout(timer);
    picker.replaceChildren();
    $("#previewSwitch").hidden = $("#preview3d").hidden = true;
    $("#planDrawing").hidden = false;
  }
  function update(next, sectors) {
    seats = null;
    view = null;
    plan = next;
    sight.update(plan, sectors);
    $("#previewSwitch").hidden = !plan;
    if (plan) {
      const selected = picker.value;
      picker.innerHTML =
        '<option value="-1">Visão geral</option>' +
        (plan.obstacles?.length
          ? '<option value="-2" disabled>Da cadeira indicada</option>'
          : "") +
        sectors
          .map(
            (s, i) =>
              '<option value="' +
              i +
              '">Do centro de ' +
              html(s.name || "Setor " + (i + 1)) +
              "</option>",
          )
          .join("");
      picker.value =
        selected === "-2"
          ? plan.obstacles?.length &&
            Number.isInteger(fromSeat) &&
            fromSeat < plan.count
            ? "-2"
            : "-1"
          : selected !== "" && Number(selected) < sectors.length
            ? selected
            : "-1";
    }
    mode(three);
  }
  $("#see3d").onclick = () => mode(true);
  $("#see2d").onclick = () => mode(false);
  picker.onchange = () => {
    turn = tilt = 0;
    const zone = Number(picker.value);
    if (zone < 0) sight.overview();
    else if (plan.obstacles?.length)
      sight.inspect(middleSeat(plan.blocks[zone]), false);
    draw();
  };
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, distance: 0 };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    drag.distance += Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    turn += ((e.clientX - drag.x) * 3) / canvas.clientWidth;
    tilt = Math.max(
      -0.8,
      Math.min(0.85, tilt + ((e.clientY - drag.y) * 2) / canvas.clientWidth),
    );
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!renderFrame)
      renderFrame = window.requestAnimationFrame(() => {
        renderFrame = null;
        draw();
      });
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => {
    if (
      e.type === "pointerup" &&
      drag?.distance < 5 &&
      picker.value === "-1" &&
      plan?.obstacles?.length
    ) {
      const index = view?.pick(canvas, e.clientX, e.clientY);
      if (index != null) sight.inspect(index);
    }
    drag = null;
    draw();
  };
  window.addEventListener("resize", draw);
  return { reset, update };
}
