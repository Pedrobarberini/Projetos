import { shows, prices, seats } from "./catalog.js";
const descriptions = [
  {
    slug: "aurora-live-tour",
    genre: "Pop",
    about:
      "Uma noite de pop com banda ao vivo. O show começa com arranjos intimistas e ganha ritmo com os sintetizadores, a bateria e um palco que muda de cor a cada música.",
  },
  {
    slug: "horizonte-acustico",
    genre: "Acústico",
    about:
      "Voz, violão e percussão dividem o palco em um encontro acústico. Entre uma canção e outra, os músicos contam como nasceram as letras e os arranjos.",
  },
  {
    slug: "festival-neon",
    genre: "Eletrônica",
    about:
      "Uma sequência de sets de música eletrônica passa pelo house e pelo techno. Projeções e feixes de luz acompanham as transições dos DJs no palco do Aurora Hall.",
  },
];

export const initial = descriptions.map((details, id) => ({
  ...details,
  id,
  title: shows[id],
  venue: "Aurora Hall",
  city: "São Paulo, SP",
  start: ["2027-11-20", "2027-11-27", "2027-12-11"][id] + "T21:00",
  sectors: prices.map((price, n) => ({
    name: ["Premium", "Plateia A", "Plateia B"][n],
    end: (n + 1) * 4,
    cents: price * 100,
  })),
  published: true,
  revision: 0,
  cover: false,
  banner: false,
}));
export const eventTime = (event) => Date.parse(event.start + ":00-03:00");
export function zoneFor(event, seat) {
  return event.sectors.findIndex((s) => seats[seat].r < s.end);
}
export function ticketCents(event, seat, rate) {
  return Math.round(event.sectors[zoneFor(event, seat)].cents * rate);
}
export function snapshot({ title, venue, city, start, sectors }) {
  return { title, venue, city, start, sectors };
}
export function validateEvent(input) {
  const requireValue = (ok, message) => {
    if (!ok) throw new Error(message);
  };
  function field(value, max) {
    requireValue(
      typeof value === "string" &&
        value.trim() &&
        value.length <= max &&
        !/[<>\u0000-\u0008]/.test(value),
      "Confira os campos de texto e remova os sinais < e >.",
    );
    return value.trim();
  }
  const { start, sectors, published } = input;
  requireValue(
    typeof published === "boolean",
    "Selecione a situação do evento.",
  );
  requireValue(
    typeof start === "string" &&
      /^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(start) &&
      Number.isFinite(eventTime(input)) &&
      new Date(start + "Z").toISOString().slice(0, 16) === start,
    "Data ou horário inválido.",
  );
  requireValue(
    Array.isArray(sectors) && sectors.length > 0 && sectors.length <= 6,
    "Use de 1 a 6 setores.",
  );
  let last = 0;
  const names = new Set();
  const zones = sectors.map((s) => {
    const name = field(s?.name, 30);
    const { end, cents } = s;
    requireValue(
      !names.has(name.toLowerCase()),
      "Cada setor precisa de um nome diferente.",
    );
    names.add(name.toLowerCase());
    requireValue(
      Number.isInteger(end) && end > last && end <= 12,
      "Os setores devem ocupar fileiras consecutivas de A a L.",
    );
    last = end;
    requireValue(
      Number.isInteger(cents) && cents >= 0 && cents <= 9999999,
      "Preço inválido. Use até R$ 99.999,99.",
    );
    return { name, end, cents };
  });
  requireValue(last === 12, "O último setor deve terminar na fileira L.");
  return {
    title: field(input.title, 90),
    venue: field(input.venue, 90),
    city: field(input.city, 60),
    genre: field(input.genre, 32),
    about: field(input.about, 1400),
    start,
    sectors: zones,
    published,
  };
}
