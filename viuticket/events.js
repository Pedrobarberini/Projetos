import { html, program, schedule, money, dateLabel } from "./display.js";
const $ = (selector) => document.querySelector(selector);
const icon = (name) => '<i aria-hidden="true" data-lucide="' + name + '"></i>';
const normalize = (text) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
export function startEvents({ icons, onPage }) {
  const genres = ["Todos", ...new Set(program.map((show) => show.genre))];
  const minimum = (i) =>
    money(
      Math.min(...program[i].sectors.map((s) => Math.round(s.cents / 2))) / 100,
    );
  const heading =
    program.length && program.every((e) => e.city === "São Paulo, SP")
      ? "Eventos em São Paulo"
      : "Agenda de eventos";
  $("#agendaTitle").textContent = heading;
  $("#agenda .spotlight").hidden = !program.length;
  if (!program.length) {
    $("#noEvents h2").textContent = "Novos eventos em breve";
    $("#noEvents p").hidden = $("#clearSearch").hidden = true;
  }

  const offline = window.location.protocol === "file:";
  const href = (path) => (offline ? "#" + path : path);
  const detailUrl = (i) => "/evento/" + program[i].slug;
  const search = $("#eventSearch");
  let genre = 0,
    active = 0;
  const time = (i) => schedule(program[i]);
  const info = (i) =>
    '<div class="show-meta"><span>' +
    icon("calendar-days") +
    time(i) +
    "</span><span>" +
    icon("map-pin") +
    html(program[i].venue) +
    " · " +
    html(program[i].city) +
    "</span></div>";

  function feature(i) {
    active = (i + program.length) % program.length;
    const event = program[active];
    $("#featured").innerHTML =
      '<img class="banner-art" alt="" fetchpriority="high" src="' +
      event.banner +
      '"/>' +
      '<div class="feature-copy"><span class="kicker">' +
      icon("sparkles") +
      "Em destaque</span><strong>" +
      html(event.title) +
      "</strong>" +
      info(active) +
      '<a class="show-action" data-page href="' +
      href(detailUrl(active)) +
      '">Ver evento' +
      icon("arrow-right") +
      "</a></div>";
    document
      .querySelectorAll("#slideDots button")
      .forEach((b, index) =>
        b.setAttribute("aria-pressed", String(index === active)),
      );
    icons();
  }
  $("#slideDots").innerHTML =
    program.length > 5
      ? ""
      : program
          .map(
            ({ title }, i) =>
              '<button aria-label="Mostrar ' +
              html(title) +
              '" data-slide="' +
              i +
              '"></button>',
          )
          .join("");
  $("#slideDots").onclick = (e) => {
    const btn = e.target.closest("[data-slide]");
    if (btn) feature(+btn.dataset.slide);
  };
  $("#previousShow").onclick = () => feature(active - 1);
  $("#nextShow").onclick = () => feature(active + 1);
  $("#genres").innerHTML = genres
    .map(
      (name, i) => '<button data-genre="' + i + '">' + html(name) + "</button>",
    )
    .join("");
  $("#showList").innerHTML = program
    .map((event, i) => {
      const [day, month] = dateLabel(event).split(" ");
      return (
        '<a class="show-card" data-page href="' +
        href(detailUrl(i)) +
        '">' +
        '<div class="show-cover"><img alt="" src="' +
        event.cover +
        '"><div class="date-stamp" aria-hidden="true"><b>' +
        day +
        "</b>" +
        month +
        "</div></div>" +
        '<div class="show-info"><span class="kicker">' +
        html(event.genre) +
        "</span><h2>" +
        html(event.title) +
        "</h2>" +
        info(i) +
        '<div class="show-price">A partir de ' +
        minimum(i) +
        " <span>" +
        icon("arrow-right") +
        "</span></div></div></a>"
      );
    })
    .join("");
  function filter() {
    const query = normalize(search.value);
    let visible = 0;
    document.querySelectorAll(".show-card").forEach((card, i) => {
      const event = program[i];
      const text = [
        event.title,
        event.genre,
        dateLabel(event),
        event.venue,
        event.city,
      ].join(" ");
      card.hidden =
        (genre !== 0 && genres[genre] !== event.genre) ||
        !normalize(text).includes(query);
      if (!card.hidden) visible++;
    });
    $("#noEvents").hidden = visible > 0;
    document
      .querySelectorAll("[data-genre]")
      .forEach((b, index) =>
        b.setAttribute("aria-pressed", String(index === genre)),
      );
  }
  search.oninput = filter;
  $("#genres").onclick = (e) => {
    const button = e.target.closest("[data-genre]");
    if (!button) return;
    genre = +button.dataset.genre;
    filter();
  };
  $("#clearSearch").onclick = () => {
    search.value = "";
    genre = 0;
    filter();
    search.focus();
  };

  function detail(i) {
    const event = program[i];
    $("#detail").innerHTML =
      '<div class="spotlight detail-banner"><img class="banner-art" alt="" src="' +
      event.banner +
      '">' +
      '<div class="feature-copy"><a class="catalog-back" href="' +
      href("/eventos") +
      '" data-page>' +
      icon("arrow-left") +
      "Todos os eventos</a>" +
      '<h1 id="detailTitle" tabindex="-1">' +
      html(event.title) +
      "</h1>" +
      info(i) +
      "</div></div>" +
      '<div class="details-grid"><div class="about-show"><span class="kicker">' +
      html(event.genre) +
      "</span><h2>Sobre o evento</h2><p>" +
      html(event.about) +
      "</p>" +
      "<h2>Local</h2><p>" +
      html(program[i].venue) +
      " · " +
      html(program[i].city) +
      "</p></div>" +
      '<section class="admission"><h2>Ingressos</h2><p>' +
      time(i) +
      "</p>" +
      '<table class="ticket-prices"><thead><tr><th>Setor</th><th>Inteira</th><th>Meia</th></tr></thead><tbody>' +
      event.sectors
        .map(
          (s) =>
            '<tr><th scope="row">' +
            html(s.name) +
            "</th><td>" +
            money(s.cents / 100) +
            "</td><td>" +
            money(Math.round(s.cents / 2) / 100) +
            "</td></tr>",
        )
        .join("") +
      "</tbody></table>" +
      '<a data-page class="show-action" href="' +
      href(detailUrl(i) + "/lugares") +
      '">Escolher lugares' +
      icon("arrow-right") +
      "</a>" +
      "<p>Confira a vista da sua poltrona em 3D antes de reservar. Simulação sem cobrança.</p></section></div>";
    icons();
  }
  function route(initial = false) {
    const path = (
      offline ? window.location.hash.slice(1) : window.location.pathname
    ).replace(/\/$/, "");
    const i = program.findIndex(
      (_, index) =>
        path === detailUrl(index) || path === detailUrl(index) + "/lugares",
    );
    const map = i >= 0 && path.endsWith("/lugares");
    const listing = i === -1;
    $("#agenda").hidden = !listing;
    $("#detail").hidden = listing || map;
    $("#booking").hidden = !map;
    $("#events").setAttribute("aria-current", listing ? "page" : "false");
    if (listing) {
      if (program.length && !$("#featured").firstElementChild) feature(0);
      filter();
    } else if (!map) detail(i);
    document.title =
      (listing ? heading : program[i].title + (map ? " • Lugares" : "")) +
      " • ViuTicket";
    onPage(map ? program[i] : null);
    if (!initial) {
      $(
        listing ? "#agendaTitle" : map ? "#bookingTitle" : "#detailTitle",
      ).focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }
  function navigate(url) {
    if (offline) {
      if (window.location.hash === url) route();
      else window.location.hash = url;
      return;
    }
    if (window.location.pathname !== url)
      window.history.pushState(null, "", url);
    route();
  }
  $("#events").onclick =
    $("#back").onclick =
    $("#brand").onclick =
      () => navigate(href("/eventos"));
  document.addEventListener("click", (e) => {
    if (
      e.defaultPrevented ||
      e.button ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.shiftKey
    )
      return;
    const anchor = e.target.closest("a[data-page]");
    if (!anchor) return;
    e.preventDefault();
    navigate(anchor.getAttribute("href"));
  });
  window.addEventListener(offline ? "hashchange" : "popstate", () => route());
  route(true);
  return (id) => {
    const i = program.findIndex((e) => e.id === id);
    navigate(href(i === -1 ? "/eventos" : detailUrl(i) + "/lugares"));
  };
}
