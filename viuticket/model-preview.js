import { createArenaView } from "./arena-view.js";
import { makeSeats, middleSeat } from "./floor.js";
import { html } from "./display.js";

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
  function draw() {
    if (!plan || !three || !canvas.clientWidth || !$("#editor").open) return;
    if (!view) {
      view = createArenaView(plan);
      view.update(makeSeats(plan), cart, () => false, colors);
    }
    const zone = Number(picker.value);
    const seat = middleSeat(plan.blocks[zone] ?? plan.blocks[0]);
    view.draw(canvas, seat, cart, zone < 0, turn, tilt, false, !!drag);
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
    plan = view = drag = null;
    turn = tilt = 0;
    three = true;
    clearTimeout(timer);
    picker.replaceChildren();
    $("#previewSwitch").hidden = $("#preview3d").hidden = true;
    $("#planDrawing").hidden = false;
  }
  function update(next, sectors) {
    view = null;
    plan = next;
    $("#previewSwitch").hidden = !plan;
    if (plan) {
      const selected = picker.value;
      picker.innerHTML =
        '<option value="-1">Visão geral</option>' +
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
        selected !== "" && Number(selected) < sectors.length ? selected : "-1";
    }
    mode(three);
  }
  $("#see3d").onclick = () => mode(true);
  $("#see2d").onclick = () => mode(false);
  picker.onchange = () => {
    turn = tilt = 0;
    draw();
  };
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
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
  canvas.onpointerup = canvas.onpointercancel = () => {
    drag = null;
    draw();
  };
  window.addEventListener("resize", draw);
  return { reset, update };
}
