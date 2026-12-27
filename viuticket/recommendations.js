import { indexAudience } from "./audience.js";
import { eyeHeight, stageTargetHeight, visibility } from "./sight.js";
import { positions, stageTarget, stageWidth } from "./venue.js";
import { maxSeats } from "./functions/catalog.js";

// Custo geométrico entre 0 e 1. Uma vista frontal, com o palco no campo
// de visão e pouca inclinação vertical, desempata os lugares desobstruídos.
function geometry(plan) {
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
  return (s, eye, highest = eye) => {
    const x = (s.mx ?? s.x) - target.x,
      z = (s.my ?? s.z) - target.z;
    const distance = Math.max(0.001, Math.hypot(x, z));
    const frontal = plan?.round
      ? 1
      : Math.min(1, Math.max(-1, (u * x + v * z) / distance));
    const angle = Math.acos(frontal);
    const vertical = target.y - s.y;
    // Para o limite inferior, permita qualquer altura do intervalo do grupo.
    const tilt = Math.abs(
      Math.atan2(
        vertical - Math.min(highest, Math.max(eye, vertical)),
        distance,
      ),
    );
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

// Algoritmo húngaro. Cada linha é uma pessoa e cada coluna, uma cadeira.
// Reutilize os vetores nas janelas sobrepostas em vez de testar até 10! ordens.
function matcher(n) {
  const u = new Float64Array(n + 1),
    v = new Float64Array(n + 1),
    min = new Float64Array(n + 1),
    used = new Uint8Array(n + 1),
    parent = new Uint8Array(n + 1),
    person = new Uint8Array(n + 1);
  return (matrix, start) => {
    u.fill(0);
    v.fill(0);
    person.fill(0);
    for (let row = 1; row <= n; row++) {
      person[0] = row;
      min.fill(Infinity);
      used.fill(0);
      let col = 0;
      do {
        used[col] = 1;
        const p = person[col];
        let delta = Infinity,
          next = 0;
        for (let j = 1; j <= n; j++) {
          if (used[j]) continue;
          const cost = matrix[p - 1][start + j - 1] - u[p] - v[j];
          if (cost < min[j]) {
            min[j] = cost;
            parent[j] = col;
          }
          if (min[j] < delta) {
            delta = min[j];
            next = j;
          }
        }
        for (let j = 0; j <= n; j++) {
          if (used[j]) {
            u[person[j]] += delta;
            v[j] -= delta;
          } else min[j] -= delta;
        }
        col = next;
      } while (person[col]);
      do {
        const prev = parent[col];
        person[col] = person[prev];
        col = prev;
      } while (col);
    }
    return person;
  };
}

export async function suggestSeats({
  plan,
  seats,
  legacySeats,
  unavailable,
  count = 1,
  zone = -1,
  eye = eyeHeight,
  eyes = null,
  full = false,
  cancelled = () => false,
  progress = () => {},
}) {
  if (!Number.isInteger(count) || count < 1 || count > maxSeats) return [];
  eyes ??= Array(count).fill(eye);
  if (eyes.length !== count || !eyes.every(Number.isFinite)) return [];
  const low = Math.min(...eyes),
    high = Math.max(...eyes);
  // Os auditórios originais usam outra escala e uma fileira curva na cena 3D.
  const space = legacySeats ? null : plan;
  const places = legacySeats ? positions(legacySeats) : seats;
  const crowd = indexAudience(space, places, eye);
  const measure = geometry(space);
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
    bounds[i] = measure(places[i], low, high).cost;
    if (run < count) continue;
    const start = i - count + 1;
    let sum = 0,
      worst = 0;
    for (let j = start; j <= i; j++) {
      sum += bounds[j];
      worst = Math.max(worst, bounds[j]);
    }
    // A janela seguinte não usa mais a primeira cadeira desta janela.
    bounds[start] = low === high ? 0.5 * (worst + sum / count) : sum / count;
    starts.push(start);
  }
  if (!starts.length || cancelled()) return [];
  const compare = (a, b) => bounds[a] - bounds[b] || a - b;
  starts.sort(compare);
  // Pessoas com a mesma altura compartilham a análise de cada cadeira.
  const cache = new Map();
  const costs = eyes.map((h) => {
    if (!cache.has(h)) cache.set(h, new Float64Array(seats.length).fill(-1));
    return cache.get(h);
  });
  const match = low === high ? null : matcher(count);
  const base = maxSeats + 1;
  // Um bloqueio de grau maior pesa mais que dez do grau imediatamente abaixo.
  const penalty = [0, 100, 100 * base, 100 * base ** 2];
  function analyze(i, eye, explain = false) {
    const coverage = {},
      causes = explain ? [] : undefined;
    const structure = visibility(plan, seats[i], causes, eye, coverage);
    // Com todos os alvos bloqueados por estruturas, o público não pode
    // piorar a classificação. Calcule-o apenas para explicar as finalistas.
    const publicView =
      structure === 2 && !explain ? "empty" : crowd.impact(i, eye);
    const head = publicView === "center" || publicView === "partial";
    const severity =
      structure === 2
        ? 3
        : coverage.center || publicView === "center"
          ? 2
          : structure || head
            ? 1
            : 0;
    if (explain)
      return {
        i,
        eye,
        structure,
        causes,
        publicView,
        severity,
        ...measure(places[i], eye),
      };
    return (
      penalty[severity] +
      (coverage.fraction ?? 0) +
      (head && structure !== 2 ? 0.25 : 0) +
      (match ? measure(places[i], eye).cost / count : 0)
    );
  }
  function score(start) {
    for (const [h, row] of cache)
      for (let i = start; i < start + count; i++)
        if (row[i] < 0) row[i] = analyze(i, h);
    const assignment = match?.(costs, start);
    let sum = match ? 0 : bounds[start];
    for (let j = 0; j < count; j++) {
      const p = assignment ? assignment[j + 1] - 1 : j;
      sum += costs[p][start + j];
    }
    return sum;
  }
  const winners = [];
  // Cada janela já examinada guarda seu custo exato. O restante está em
  // ordem de custo mínimo e pode ser descartado assim que não houver ganho.
  let examined = 0;
  while (winners.length < 3) {
    let best = -1;
    for (let k = 0; k < starts.length; k++) {
      if (k % 8 === 0 && performance.now() - lastYield > 12) {
        progress(examined, starts.length);
        await pause();
        if (cancelled()) return [];
        lastYield = performance.now();
      }
      const i = starts[k];
      if (k >= examined && best !== -1 && bounds[i] > bounds[best] + 1e-10)
        break;
      if (!disjoint(winners, i, count)) continue;
      if (k >= examined) {
        bounds[i] = score(i);
        examined = k + 1;
      }
      if (best === -1 || compare(i, best) < 0) best = i;
    }
    if (best === -1) break;
    winners.push(best);
  }
  return winners.map((start) => {
    const assignment = match?.(costs, start);
    // Estabilize empates de altura pela ordem de preenchimento.
    const used = new Set();
    const items = Array.from({ length: count }, (_, offset) => {
      const h = eyes[assignment ? assignment[offset + 1] - 1 : offset];
      const member = eyes.findIndex((eye, p) => eye === h && !used.has(p));
      used.add(member);
      return { ...analyze(start + offset, h, true), member };
    });
    return { zone: seats[start].zone, items };
  });
}
