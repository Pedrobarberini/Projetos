import { indexAudience } from "./audience.js";
import { eyeHeight, stageTargetHeight, visibility } from "./sight.js";
import { positions, stageTarget, stageWidth } from "./venue.js";
import { maxSeats } from "./functions/catalog.js";

// Custo geométrico entre 0 e 1. Uma vista frontal, com o palco no campo
// de visão e pouca inclinação vertical, desempata os lugares desobstruídos.
function geometry(plan, eye) {
  const target = plan
    ? { x: 0, y: stageTargetHeight(plan), z: 0 }
    : stageTarget;
  let u = 0,
    v = 1,
    half = stageWidth;
  if (plan?.stageCorners) {
    const [a, b] = plan.stageCorners;
    const width = Math.hypot(b.x - a.x, b.y - a.y);
    u = (b.y - a.y) / width;
    v = (a.x - b.x) / width;
    half = plan.stageW;
  } else if (plan) {
    ({ u, v } = plan.blocks[0]);
    half = Math.max(plan.stageW, plan.stageH);
  }
  return (s) => {
    const x = (s.mx ?? s.x) - target.x,
      z = (s.my ?? s.z) - target.z;
    const distance = Math.max(0.001, Math.hypot(x, z));
    const frontal = plan?.round
      ? 1
      : Math.min(1, Math.max(-1, (u * x + v * z) / distance));
    const angle = Math.acos(frontal);
    const tilt = Math.abs(Math.atan2(target.y - s.y - eye, distance));
    const ratio = distance / (1.25 * half);
    const range = 1 - Math.min(ratio, 1 / ratio);
    return {
      angle,
      tilt,
      cost:
        (0.49 * angle) / Math.PI + 0.33 * range + (0.18 * tilt) / (Math.PI / 2),
    };
  };
}

const disjoint = (winners, i, count) =>
  winners.every((start) => Math.abs(start - i) >= count);
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

export async function suggestSeats({
  plan,
  seats,
  legacySeats,
  unavailable,
  count = 1,
  zone = -1,
  eye = eyeHeight,
  full = false,
  cancelled = () => false,
  progress = () => {},
}) {
  if (!Number.isInteger(count) || count < 1 || count > maxSeats) return [];
  // Os auditórios originais usam outra escala e uma fileira curva na cena 3D.
  const space = legacySeats ? null : plan;
  const places = legacySeats ? positions(legacySeats) : seats;
  const crowd = indexAudience(space, places, eye);
  const measure = geometry(space, eye);
  const bounds = new Float64Array(seats.length),
    starts = [];
  let lastYield = performance.now(),
    run = 0;
  for (let i = 0; i < seats.length; i++) {
    if (i % 512 === 0 && performance.now() - lastYield > 12) {
      await pause();
      if (cancelled()) return [];
      lastYield = performance.now();
    }
    const seat = seats[i],
      off = unavailable(i);
    // O público de outros setores também pode entrar na linha de visão.
    if (off || full) crowd.add(i);
    if (off || (zone !== -1 && zone !== seat.zone)) {
      run = 0;
      continue;
    }
    const prev = seats[i - 1];
    if (
      run &&
      (seat.r !== prev.r || seat.zone !== prev.zone || seat.x - prev.x > 1.01)
    )
      run = 0;
    run++;
    bounds[i] = measure(places[i]).cost;
    if (run < count) continue;
    const start = i - count + 1;
    let sum = 0,
      worst = 0;
    for (let j = start; j <= i; j++) {
      sum += bounds[j];
      worst = Math.max(worst, bounds[j]);
    }
    // A janela seguinte não usa mais a primeira cadeira desta janela.
    bounds[start] = 0.5 * (worst + sum / count);
    starts.push(start);
  }
  if (!starts.length || cancelled()) return [];
  const compare = (a, b) => bounds[a] - bounds[b] || a - b;
  starts.sort(compare);
  const costs = new Float64Array(seats.length).fill(-1);
  function analyze(i, explain = false) {
    const coverage = {},
      causes = explain ? [] : undefined;
    const structure = visibility(plan, seats[i], causes, eye, coverage);
    // Com todos os alvos bloqueados por estruturas, o público não pode
    // piorar a classificação. Calcule-o apenas para explicar as finalistas.
    const publicView = structure === 2 && !explain ? "empty" : crowd.impact(i);
    const head = publicView === "center" || publicView === "partial";
    const severity =
      structure === 2
        ? 3
        : coverage.center || publicView === "center"
          ? 2
          : structure || head
            ? 1
            : 0;
    costs[i] =
      severity * 100 +
      (coverage.fraction ?? 0) +
      (head && structure !== 2 ? 0.25 : 0);
    if (explain)
      return {
        i,
        structure,
        causes,
        publicView,
        severity,
        ...measure(places[i]),
      };
  }
  const winners = [];
  // O custo geométrico é o menor custo possível. Encontradas três opções
  // livres sem assentos em comum, nenhuma das seguintes pode superá-las.
  for (let k = 0; k < starts.length; k++) {
    if (k % 8 === 0 && performance.now() - lastYield > 12) {
      progress(k, starts.length);
      await pause();
      if (cancelled()) return [];
      lastYield = performance.now();
    }
    const i = starts[k];
    if (!disjoint(winners, i, count)) continue;
    let worst = 0,
      sum = 0;
    for (let j = i; j < i + count; j++) {
      if (costs[j] < 0) analyze(j);
      const cost = costs[j];
      worst = Math.max(worst, Math.floor(cost / 100));
      sum += cost;
    }
    // A pior cadeira do grupo vem primeiro, seguida do risco agregado.
    bounds[i] += worst * 10000 + sum;
    if (!worst) winners.push(i);
    if (winners.length === 3) break;
  }
  if (winners.length < 3) {
    starts.sort(compare);
    for (const i of starts) {
      if (disjoint(winners, i, count)) winners.push(i);
      if (winners.length === 3) break;
    }
  }
  return winners.map((start) => {
    const items = Array.from({ length: count }, (_, offset) =>
      analyze(start + offset, true),
    );
    return { zone: seats[start].zone, items };
  });
}
