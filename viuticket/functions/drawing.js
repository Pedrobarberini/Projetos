// Os quatro pontos seguem o sentido horário na imagem. A aresta 0–1
// marca a frente do palco ou a primeira fileira de cada setor.
export function interpolate(corners, across, depth) {
  const [a, b, c, d] = corners;
  const mix = (k) =>
    (a[k] + (b[k] - a[k]) * across) * (1 - depth) +
    (d[k] + (c[k] - d[k]) * across) * depth;
  return { x: mix("x"), y: mix("y") };
}
export function turnCorners(corners, steps = 1) {
  return corners.slice(steps).concat(corners.slice(0, steps));
}
export function rectangle(a, b, stage) {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  const right = Math.max(a.x, b.x),
    bottom = Math.max(a.y, b.y);
  const corners = [
    { x, y },
    { x: right, y },
    { x: right, y: bottom },
    { x, y: bottom },
  ];
  if (!stage) return turnCorners(corners, 2);
  const center = interpolate(stage, 0.5, 0.5);
  const distances = corners.map((_, i) => {
    const edge = interpolate(turnCorners(corners, i), 0.5, 0);
    return Math.hypot(center.x - edge.x, center.y - edge.y);
  });
  return turnCorners(corners, distances.indexOf(Math.min(...distances)));
}

// Um eixo que separa dois quadriláteros convexos é perpendicular a uma aresta.
// Permita limites em comum, sem sobrepor os interiores.
function separated(a, b) {
  return a.some((v, i) => {
    const next = a[(i + 1) % 4];
    return b.every(
      (p) =>
        (next.x - v.x) * (p.y - v.y) - (next.y - v.y) * (p.x - v.x) <= 1e-6,
    );
  });
}
export const maxObstacles = 64;
function validateObstacles({ obstacles = [], width, height }) {
  if (!Array.isArray(obstacles) || obstacles.length > maxObstacles)
    throw Error("Use até " + maxObstacles + " paredes e pilares por evento.");
  const within = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  const point = (x, y) => within(x, 0, width) && within(y, 0, height);
  return obstacles.map((o, i) => {
    const { kind, x, y, endX, endY, size, base, height: vertical } = o ?? {};
    const wall = kind === "wall";
    if (
      (!wall && kind !== "pillar") ||
      !point(x, y) ||
      (wall && (!point(endX, endY) || Math.hypot(x - endX, y - endY) < 1))
    )
      throw Error("Confira a posição do obstáculo " + (i + 1) + " na planta.");
    if (
      !within(size, 1, 1000) ||
      !within(base, 0, 100) ||
      !within(vertical, 0.01, 100)
    )
      throw Error(
        "Confira as medidas do obstáculo " +
          (i + 1) +
          ". Use de 1 a 1.000 cm de largura, base de 0 a 100 m e altura de 0,01 a 100 m.",
      );
    return {
      kind,
      x,
      y,
      ...(wall ? { endX, endY } : {}),
      size,
      base,
      height: vertical,
    };
  });
}
export function validateDrawing(input, count) {
  if (input == null) return null;
  const { width, height, areas } = input;
  if (
    ![width, height].every(
      (n) => Number.isInteger(n) && n >= 32 && n <= 2400,
    ) ||
    !Array.isArray(areas) ||
    areas.length !== count
  )
    throw Error("Confira o tamanho da planta e marque todos os setores.");
  const names = ["Palco", ...areas.map((_, i) => "Setor " + (i + 1))];
  const shapes = [input.stage, ...areas.map((a) => a?.corners)].map(
    (points, i) => {
      if (!Array.isArray(points) || points.length !== 4)
        throw Error("Falta marcar a área de " + names[i] + ".");
      const corners = points.map((p) => {
        if (
          !Number.isFinite(p?.x) ||
          !Number.isFinite(p?.y) ||
          p.x < 0 ||
          p.x > width ||
          p.y < 0 ||
          p.y > height
        )
          throw Error(
            "Mantenha os cantos de " + names[i] + " dentro da planta.",
          );
        return { x: p.x, y: p.y };
      });
      for (let j = 0; j < 4; j++) {
        const a = corners[j],
          b = corners[(j + 1) % 4],
          c = corners[(j + 3) % 4];
        const x = b.x - a.x,
          y = b.y - a.y,
          u = c.x - a.x,
          v = c.y - a.y;
        const l = Math.hypot(x, y),
          m = Math.hypot(u, v);
        if (
          l < Math.max(2, Math.min(width, height) * 0.006) ||
          x * v - y * u < 0.2 * l * m
        )
          throw Error(
            "Ajuste os quatro cantos de " +
              names[i] +
              ". Evite áreas estreitas ou lados cruzados.",
          );
      }
      return corners;
    },
  );
  for (let i = 0; i < shapes.length; i++)
    for (let j = 0; j < i; j++) {
      if (!separated(shapes[i], shapes[j]) && !separated(shapes[j], shapes[i]))
        throw Error(
          names[j] + " e " + names[i] + " se sobrepõem. Ajuste os contornos.",
        );
    }
  const obstacles = validateObstacles(input);
  const deck = input.deck === undefined ? 1 : input.deck;
  if (!Number.isFinite(deck) || deck < 0 || deck > 30)
    throw Error("A altura do piso do palco deve estar entre 0 e 30 m.");
  return {
    width,
    height,
    stage: shapes[0],
    obstacles,
    ...(obstacles.length ? { deck } : {}),
    areas: areas.map((a, i) => {
      const { elevation = 0, rise = 18 } = a;
      if (
        !Number.isFinite(elevation) ||
        elevation < 0 ||
        elevation > 100 ||
        !Number.isInteger(rise) ||
        rise < 0 ||
        rise > 100
      )
        throw Error(
          "Use altura inicial de 0 a 100 m e desnível de 0 a 100 cm por fileira.",
        );
      return { corners: shapes[i + 1], elevation, rise };
    }),
  };
}
