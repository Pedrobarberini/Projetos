// A planta SVG é a referência horizontal do auditório. A altura é estimada.
import { OrthographicCamera, PerspectiveCamera, Vector3, Matrix4 } from "three";

export const plan = {
  center: 400,
  rowA: 112,
  pitchX: 28,
  pitchY: 27,
  stageHalf: 215,
  stageEnd: 54,
  stageCenter: 30,
  unit: 0.028,
  rise: 0.18,
  eye: 1.23,
};
const {
  center,
  rowA,
  pitchX,
  pitchY,
  stageHalf,
  stageEnd,
  stageCenter,
  unit,
  rise,
} = plan;
export const stagePath =
  "M" +
  (center - stageHalf) +
  " " +
  stageEnd +
  " Q" +
  center +
  " " +
  (2 * stageCenter - stageEnd) +
  " " +
  (center + stageHalf) +
  " " +
  stageEnd;
export const mapSeat = (s) => ({
  x: center + s.x * pitchX,
  y: rowA + s.y * pitchY,
});
export const stageWidth = stageHalf * unit;
export const stageFront = (x) =>
  (stageCenter + (stageEnd - stageCenter) * (x / stageWidth) ** 2 - rowA) *
  unit;
export const stageTarget = new Vector3(0, 1.93, stageFront(0) - 0.92);
export function positions(seats) {
  return seats.map((s, i) => {
    const { x, y } = mapSeat(s);
    const a = seats[i - 1]?.r === s.r ? seats[i - 1] : s;
    const b = seats[i + 1]?.r === s.r ? seats[i + 1] : s;
    return {
      ...s,
      x: (x - center) * unit,
      z: (y - rowA) * unit,
      y: s.r * rise,
      yaw: Math.atan2((a.y - b.y) * pitchY, (b.x - a.x) * pitchX),
    };
  });
}
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export function cameraFor(
  places,
  focus,
  aspect,
  overview,
  turn = 0,
  tilt = 0,
  eye = plan.eye,
) {
  let camera;
  if (overview) {
    const elev = clamp(1.105 + tilt, 0.66, Math.PI / 2);
    camera = new OrthographicCamera(-1, 1, 1, -1, 0.05, 100);
    const aim = new Vector3(0, 1, 3.3);
    camera.position
      .set(
        Math.sin(turn) * Math.cos(elev),
        Math.sin(elev),
        Math.cos(turn) * Math.cos(elev),
      )
      .multiplyScalar(35)
      .add(aim);
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    // Ajusta o enquadramento à tela com a cena já inclinada.
    const bounds = places.map((s) => new Vector3(s.x, s.y + 0.58, s.z));
    for (const x of [-stageWidth, stageWidth])
      bounds.push(
        new Vector3(x, 0.6, stageFront(x)),
        new Vector3(x, 4.78, -4.3),
      );
    bounds.forEach((v) => v.applyMatrix4(camera.matrixWorldInverse));
    const xs = bounds.map((v) => v.x),
      ys = bounds.map((v) => v.y);
    const left = Math.min(...xs) - 1.23,
      right = Math.max(...xs) + 1.23,
      bottom = Math.min(...ys) - 0.85,
      top = Math.max(...ys) + 0.36;
    const h = Math.max(top - bottom, (right - left) / aspect) / 2,
      w = h * aspect;
    camera.left = (left + right) / 2 - w;
    camera.right = camera.left + w * 2;
    camera.bottom = (top + bottom) / 2 - h;
    camera.top = camera.bottom + h * 2;
    camera.updateProjectionMatrix();
  } else {
    const s = places[focus];
    const fov =
      (2 * Math.atan(Math.tan(0.81) / clamp(aspect, 1.22, 2.08)) * 180) /
      Math.PI;
    camera = new PerspectiveCamera(fov, aspect, 0.04, 90);
    camera.position.set(s.x, s.y + eye, s.z);
    camera.rotation.order = "YXZ";
    camera.lookAt(stageTarget);
    camera.rotation.y += turn;
    camera.rotation.x = clamp(camera.rotation.x + tilt, -1.14, 1.05);
    camera.updateMatrixWorld();
  }
  return camera;
}
export function projection(camera) {
  return new Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse,
  );
}
export function screenPoint(p, matrix, w, h) {
  const v = new Vector3(p.x, p.y, p.z).applyMatrix4(matrix);
  return { x: ((1 + v.x) * w) / 2, y: ((1 - v.y) * h) / 2, depth: v.z };
}
