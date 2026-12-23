// Um único sistema de coordenadas para a planta, a câmera e o servidor.
export const shows = [
  "Aurora Live Tour",
  "Horizonte Acústico",
  "Festival Neon",
];
export const dates = ["20 Nov 2027", "27 Nov 2027", "11 Dez 2027"];
export const prices = [320, 240, 160];
export const maxSeats = 10;
export const holdMinutes = 15;
export const seats = Array.from({ length: 240 }, (_, i) => {
  const r = Math.floor(i / 20),
    c = i % 20,
    x = c - 9.5 + (c < 5 ? -1.3 : c >= 15 ? 1.3 : 0),
    y = r + (r >= 4 ? 0.55 : 0) + (r >= 8 ? 0.55 : 0) - x * x * 0.008;
  return {
    i,
    x,
    y,
    r,
    id: "ABCDEFGHIJKL"[r] + (c + 1),
    zone: Math.floor(r / 4),
  };
});
export function blocked(show, i) {
  return (
    show < shows.length &&
    ![109, 110].includes(i) &&
    Math.sin(i * 13 + show * 3) > 0.72
  );
}
export const media = {
  layout: { key: "public/vibra-hall-v1.json", type: "application/json" },
  stage: { key: "public/show-v1.jpg", type: "image/jpeg" },
};
