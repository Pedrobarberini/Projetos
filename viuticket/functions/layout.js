import { validateDrawing } from "./drawing.js";
// A ordem dos setores e das fileiras define os índices do inventário.
// As versões anteriores guardavam só a última fileira e tinham 20 colunas.
export const maxCapacity = 250000;
export const maxDimension = 1000;
export const sides = ["bottom", "left", "top", "right"];
export const stages = ["top", "right", "bottom", "left", "center"];
export const sideNames = {
  top: "Acima",
  bottom: "Abaixo",
  left: "À esquerda",
  right: "À direita",
};
export function rowLabel(index) {
  let result = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    result = String.fromCharCode(65 + ((n - 1) % 26)) + result;
  return result;
}
export function sections(event) {
  let start = 0,
    first = 0;
  return event.sectors.map((s, zone) => {
    const rows = s.rows ?? s.end - first,
      columns = s.columns ?? 20;
    const side = s.side ?? sides[zone % 4];
    const count = rows * columns;
    const block = { zone, rows, columns, side, start, first, count };
    start += count;
    first += rows;
    return block;
  });
}
export function capacity(event) {
  return sections(event).reduce((sum, s) => sum + s.count, 0);
}
export function address(event, i) {
  if (!Number.isInteger(i) || i < 0) return null;
  const b = sections(event).find((s) => i < s.start + s.count);
  if (!b) return null;
  const local = i - b.start,
    r = b.first + Math.floor(local / b.columns),
    column = local % b.columns;
  return { zone: b.zone, r, column, id: rowLabel(r) + (column + 1) };
}
export function seatName(event, i) {
  return address(event, i)?.id ?? "—";
}
export function seatIndex(event, label) {
  const match = /^([A-Z]+)\s*0*([1-9]\d*)$/.exec(label.trim().toUpperCase());
  if (!match) return -1;
  const row =
    [...match[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const col = Number(match[2]) - 1;
  const b = sections(event).find(
    (s) => row >= s.first && row < s.first + s.rows,
  );
  return b && col < b.columns
    ? b.start + (row - b.first) * b.columns + col
    : -1;
}
export function sameLayout(a, b) {
  const shape = (e) => [
    validateDrawing(e.drawing, e.sectors.length),
    e.stage ?? "top",
    e.offset ?? 0,
    sections(e).map((s) => [
      s.rows,
      s.columns,
      e.stage === "center" ? s.side : "",
    ]),
  ];
  return JSON.stringify(shape(a)) === JSON.stringify(shape(b));
}
export function validateLayout(input) {
  const { sectors, stage = "top", offset = 0 } = input;
  if (
    !stages.includes(stage) ||
    !Number.isInteger(offset) ||
    Math.abs(offset) > 100
  )
    throw Error("Posição de palco inválida.");
  const legacy = sectors.every(
    (s) => s?.rows === undefined && s?.columns === undefined,
  );
  if (legacy && sectors.at(-1)?.end !== 12)
    throw Error("Confira as fileiras da planta anterior.");
  let total = 0,
    first = 0;
  const sizes = sectors.map((s, index) => {
    const rows = legacy ? s.end - first : s.rows,
      columns = legacy ? 20 : s.columns,
      side = s.side ?? sides[index % 4];
    if (
      !sides.includes(side) ||
      ![rows, columns].every(
        (n) => Number.isInteger(n) && n > 0 && n <= maxDimension,
      )
    )
      throw Error(
        "Use de 1 a 1.000 fileiras e de 1 a 1.000 cadeiras por fileira em cada setor.",
      );
    total += rows * columns;
    first += rows;
    return { rows, columns, side };
  });
  if (total > maxCapacity)
    throw Error("A capacidade total deve ser de até 250.000 lugares.");
  const drawing = validateDrawing(input.drawing, sectors.length);
  return {
    stage: drawing ? "top" : stage,
    offset: drawing || stage === "center" ? 0 : offset,
    sizes,
    drawing,
  };
}
