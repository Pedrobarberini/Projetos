import aurora from "./shows/aurora.jpg";
import spotlight from "./shows/destaque.jpg";
import horizonte from "./shows/horizonte.jpg";
import neon from "./shows/neon.jpg";
import { initial } from "./functions/program.js";

export const html = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export const defaultCover = (id) => [aurora, horizonte, neon][id] || spotlight;
export const defaultBanner = (id) => (id === 0 ? spotlight : defaultCover(id));
export const artUrl = (event, kind) =>
  "/api/art/" + event.id + "/" + kind + "?v=" + event.revision;
export function withArt(e) {
  const cover = e.cover ? artUrl(e, "cover") : defaultCover(e.id);
  return {
    ...e,
    cover,
    banner: e.banner
      ? artUrl(e, "banner")
      : e.cover
        ? cover
        : defaultBanner(e.id),
  };
}
export const program = initial.map(withArt);
export function dateLabel(e) {
  const [year, month, day] = e.start.slice(0, 10).split("-");
  return [
    day,
    "Jan Fev Mar Abr Mai Jun Jul Ago Set Out Nov Dez".split(" ")[
      Number(month) - 1
    ],
    year,
  ].join(" ");
}
export const hour = (e) => e.start.slice(11, 16);
export const schedule = (e) => dateLabel(e) + " · " + hour(e);
const reais = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
export const money = (n) => reais.format(n).replace(/\u00a0/g, " ");
export const reference = (o) => "VT-" + o.id.slice(0, 8).toUpperCase();
