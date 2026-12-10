const filters = document.querySelector(".filters");
const query = document.querySelector("#query");
const year = document.querySelector("#year");
const includeUnplaced = document.querySelector("#include-unplaced");
const groupBy = document.querySelector("#group-by");
const tournamentView = groupBy.querySelector('[value="tournament"]');
const exportActions = document.querySelector(".export-actions");
const exportToggle = document.querySelector("#export-toggle");
const exportOptions = document.querySelector("#export-options");
const status = document.querySelector("#status");
const results = document.querySelector("#results");
const locale = document.documentElement.lang;
const monthFormat = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const badgeMonthFormat = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });

function normalize(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function ageCategoryLabel(value) {
  return value
    ?.replace(/^Seniors\b/i, "Erwachsene")
    .replace(/\s+-\s+Female$/i, " – weiblich")
    .replace(/\s+-\s+Male$/i, " – männlich")
    .replace(/^Veterans M$/i, "Veteranen");
}

function label(text, url) {
  const element = document.createElement(url ? "a" : "span");
  element.textContent = text;
  if (url) element.href = url;
  return element;
}

function tournamentTitle(result, { showMonthAndYear = false, category } = {}) {
  const title = document.createElement("span");
  title.className = "tournament-title";
  if (result.date) {
    const date = new Date(result.date);
    const badge = document.createElement("time");
    badge.className = "date-badge";
    badge.dateTime = result.date;
    badge.append(
      Object.assign(document.createElement("span"), { className: "sr", textContent: dayFormat.format(date) }),
      Object.assign(document.createElement("span"), { className: "date-day", ariaHidden: "true", textContent: date.getUTCDate() }),
    );
    if (showMonthAndYear) {
      badge.append(Object.assign(document.createElement("span"), {
        className: "date-month",
        ariaHidden: "true",
        textContent: `${badgeMonthFormat.format(date)} ’${result.date.slice(2, 4)}`,
      }));
    }
    title.append(badge);
  }
  const name = document.createElement("span");
  name.append(label(result.competition ?? "Turnier", result.competition_url));
  if (category) {
    name.append(Object.assign(document.createElement("small"), { className: "mobile-category", textContent: category }));
  }
  title.append(name);
  return title;
}

function matchingRows(rows) {
  const terms = normalize(query.value).trim().split(/\s+/).filter(Boolean);
  return rows.filter(row =>
    (!year.value || row.date.startsWith(year.value)) &&
    (includeUnplaced.checked || row.place != null) &&
    terms.every(term => row.search.includes(term))
  );
}

function celebrateKirby() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const { left, top, width, height } = query.getBoundingClientRect();
  const burst = document.createElement("div");
  burst.className = "confetti";
  burst.setAttribute("aria-hidden", "true");
  burst.style.left = `${left + width / 2}px`;
  burst.style.top = `${top + height / 2}px`;
  document.body.append(burst);

  const colors = ["#cf230f", "#f0c24b", "#fff", "#11121d"];
  for (let index = 0; index < 24; index++) {
    const piece = burst.appendChild(document.createElement("span"));
    piece.style.backgroundColor = colors[index % colors.length];
    const spread = (Math.random() - .5) * Math.min(window.innerWidth, 420);
    const rise = 40 + Math.random() * 90;
    piece.animate([
      { transform: "translate(0, 0) rotate(0turn)" },
      { transform: `translate(${spread * .55}px, ${-rise}px) rotate(.45turn)`, offset: .4 },
      { transform: `translate(${spread}px, 145px) rotate(1.2turn)`, opacity: 0 },
    ], { duration: 700 + Math.random() * 350, easing: "ease-out", fill: "forwards" });
  }
  setTimeout(() => burst.remove(), 1100);
}

function groupRows(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const value = key(row);
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(row);
  }
  return groups;
}

function tournamentsByMonth(rows) {
  return [...groupRows(rows, row => row.date.slice(0, 7))].map(([month, entries]) => {
    const tournaments = [...groupRows(entries, row => row.competition_id).values()];
    tournaments.sort(([a], [b]) => a.date.localeCompare(b.date));
    return { month, tournaments };
  });
}

function fightersByLatestResult(rows) {
  return [...groupRows(rows, row => row.athleteId).values()]
    .sort(([a], [b]) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
}

function placement(value) {
  const chip = document.createElement("span");
  chip.className = "place";
  if (value == null) {
    chip.classList.add("unplaced");
    chip.append(Object.assign(document.createElement("span"), { ariaHidden: "true", textContent: "–" }));
    chip.append(Object.assign(document.createElement("span"), { className: "sr", textContent: "Ohne Rang" }));
  } else {
    if ([1, 2, 3].includes(value)) chip.classList.add(`place-${value}`);
    chip.textContent = value;
  }
  return chip;
}

function resultGroup(rows, byTournament) {
  const first = rows[0];
  const section = document.createElement("section");
  section.className = byTournament ? "result-group" : "result-group fighter-group";
  const id = byTournament ? `tournament-${first.competition_id}` : `fighter-${first.athleteId}`;
  const heading = document.createElement(byTournament ? "h3" : "h2");
  heading.id = id;
  heading.append(byTournament ? tournamentTitle(first) : label(first.name, first.profileUrl));
  section.append(heading);

  const table = document.createElement("table");
  table.setAttribute("aria-labelledby", id);
  const headers = table.createTHead().insertRow();
  for (const title of [byTournament ? "Judoka" : "Turnier", "Kategorie", "Rang"]) {
    const head = document.createElement("th");
    head.scope = "col";
    head.textContent = title;
    headers.append(head);
  }

  const body = table.createTBody();
  for (const result of rows) {
    const row = body.insertRow();
    const subject = row.insertCell();
    const category = [result.age_category, result.weight_category].filter(Boolean).join(" · ");
    subject.append(byTournament ? label(result.name, result.profileUrl) :
      tournamentTitle(result, { showMonthAndYear: true, category }));
    const details = document.createElement("small");
    details.textContent = category;
    row.insertCell().append(details);
    row.insertCell().append(placement(result.place));
  }
  section.append(table);
  return section;
}

function render(matches) {
  const items = document.createDocumentFragment();
  if (tournamentView.checked) {
    for (const { month, tournaments } of tournamentsByMonth(matches)) {
      const monthSection = items.appendChild(document.createElement("section"));
      monthSection.className = "result-month";
      const heading = monthSection.appendChild(document.createElement("h2"));
      heading.textContent = month ? monthFormat.format(new Date(`${month}-01`)) : "Datum unbekannt";
      for (const tournament of tournaments) {
        monthSection.append(resultGroup(tournament, true));
      }
    }
  } else {
    for (const fighter of fightersByLatestResult(matches)) items.append(resultGroup(fighter, false));
  }
  results.replaceChildren(items);
  exportToggle.disabled = matches.length === 0;
  if (exportToggle.disabled) setExportOpen(false);
  if (matches.length) {
    const fighters = new Set(matches.map(row => row.athleteId)).size;
    status.textContent = `${matches.length} ${matches.length === 1 ? "Ergebnis" : "Ergebnisse"} · ${fighters} Judoka`;
  } else {
    status.textContent = "Keine Ergebnisse für diese Filter.";
  }
}

function setExportOpen(open) {
  exportToggle.setAttribute("aria-expanded", String(open));
  exportOptions.hidden = !open;
}

function setupExports(rows) {
  exportToggle.addEventListener("click", () => setExportOpen(exportOptions.hidden));
  function closeOutside(event) {
    if (!exportOptions.hidden && !exportActions.contains(event.target)) setExportOpen(false);
  }
  document.addEventListener("click", closeOutside);
  document.addEventListener("focusin", closeOutside);
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || exportOptions.hidden) return;
    event.preventDefault();
    setExportOpen(false);
    exportToggle.focus();
  });

  const actions = { download: downloadTsv, "export-pdf": printResultsPdf, "export-idml": downloadIdml };
  for (const [id, action] of Object.entries(actions)) {
    document.getElementById(id).addEventListener("click", () => {
      setExportOpen(false);
      exportToggle.focus();
      action(matchingRows(rows));
    });
  }
}

function tsvCell(value) {
  const text = String(value ?? "").replace(/[\t\r\n]+/g, " ").trim();
  const safeWeight = /^-\d+(?:[.,]\d+)?(?:\s*kg)?$/i.test(text);
  return /^[=+\-@]/.test(text) && !safeWeight ? "'" + text : text;
}

function downloadFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportFilename() {
  return `jjcb-ergebnisse-${year.value || "alle-jahre"}`;
}

function downloadTsv(rows) {
  const tournaments = tournamentsByMonth(rows).flatMap(group => group.tournaments);
  const sections = tournaments.map(tournament => {
    const first = tournament[0];
    const lines = [
      [first.competition ?? "Turnier", first.date],
      ["Altersklasse", "Gewichtsklasse", "Judoka", "Rang"],
      ...tournament.map(row => [row.age_category, row.weight_category, row.name, row.place]),
    ];
    return lines.map(line => line.map(tsvCell).join("\t")).join("\r\n");
  });
  const tsv = sections.join("\r\n\r\n");
  const file = new Blob(["\uFEFF", tsv, "\r\n"], {
    type: "text/tab-separated-values;charset=utf-8",
  });
  downloadFile(file, `${exportFilename()}.tsv`);
}

function printTournaments(rows) {
  return tournamentsByMonth(rows).flatMap(({ tournaments }) => tournaments.map(entries => {
    const first = entries[0];
    const date = first.date ? new Date(first.date) : null;
    return {
      title: first.competition ?? "Turnier",
      date: date && {
        value: first.date,
        label: dayFormat.format(date),
        month: badgeMonthFormat.format(date),
        day: date.getUTCDate(),
      },
      entries: entries.map(({ age_category, weight_category, name, place }) => ({
        category: [age_category, weight_category?.replace(/\s+kg$/i, "kg")].filter(Boolean).join(" · "),
        name,
        place,
      })),
    };
  }));
}

function calendarDate(page, date) {
  const calendar = page.createElement("time");
  calendar.className = "calendar";
  calendar.dateTime = date.value;
  calendar.setAttribute("aria-label", date.label);
  const month = calendar.appendChild(page.createElement("span"));
  month.className = "calendar-month";
  month.textContent = date.month;
  const day = calendar.appendChild(page.createElement("span"));
  day.className = "calendar-day";
  day.textContent = date.day;
  return calendar;
}

function printDocument(rows, filename, css) {
  const page = document.implementation.createHTMLDocument(filename);
  page.documentElement.lang = document.documentElement.lang;
  const charset = page.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  page.head.prepend(charset);
  page.head.append(document.querySelector('meta[name="viewport"]').cloneNode());
  page.head.appendChild(page.createElement("style")).textContent = css;

  const main = page.body.appendChild(page.createElement("main"));

  for (const tournament of printTournaments(rows)) {
    const table = main.appendChild(page.createElement("table"));
    const columns = table.appendChild(page.createElement("colgroup"));
    for (const column of ["category", "name", "position"]) {
      columns.appendChild(page.createElement("col")).className = column;
    }
    const head = table.createTHead();
    const crossHeader = head.insertRow().appendChild(page.createElement("th"));
    crossHeader.colSpan = 3;
    const title = crossHeader.appendChild(page.createElement("h2"));
    if (tournament.date) title.append(calendarDate(page, tournament.date));
    title.appendChild(page.createElement("span")).textContent = tournament.title;

    const body = table.createTBody();
    for (const entry of tournament.entries) {
      const row = body.insertRow();
      row.insertCell().textContent = entry.category;
      row.insertCell().textContent = entry.name;
      row.insertCell().append(placement(entry.place));
    }
  }
  return page;
}

async function exportAsset(filename, options) {
  const response = await fetch(`./site/${filename}`, options);
  if (!response.ok) throw new Error(`${filename}: HTTP ${response.status}`);
  return response;
}

async function exportFont(family, filename) {
  const response = await exportAsset(filename);
  const font = new Blob([await response.arrayBuffer()], { type: "font/ttf" });
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(font);
  });
  return `@font-face { font-family: "${family}"; src: url("${url}") format("truetype"); font-weight: 200 900; }`;
}

async function printResultsPdf(rows) {
  const filename = exportFilename();
  const preview = window.open("", "_blank");
  if (!preview) {
    status.textContent = "Bitte Pop-ups zulassen, um die Ergebnisse zu drucken.";
    return;
  }

  try {
    const styles = await Promise.all([
      exportAsset("canva.css", { cache: "no-cache" }).then(response => response.text()),
      exportFont("Work Sans", "work-sans.ttf"),
      exportFont("Nunito Sans", "nunito-sans.ttf"),
    ]);
    if (preview.closed) return;
    const page = printDocument(rows, filename, styles.join("\n"));
    // The doctype keeps the print window in standards mode.
    preview.document.open();
    preview.document.write(`<!doctype html>\n${page.documentElement.outerHTML}`);
    preview.document.close();
    await preview.document.fonts.ready;
    if (!preview.closed) preview.print();
  } catch (error) {
    preview.close();
    console.error(error);
    status.textContent = "Export fehlgeschlagen. Bitte erneut versuchen.";
  }
}

async function downloadIdml(rows) {
  const filename = exportFilename();
  try {
    // Resolve from the page so this works with the Pages build's inlined script too.
    const { createIdml } = await import(new URL("./site/idml.js", document.baseURI));
    downloadFile(createIdml(printTournaments(rows), filename), `${filename}.idml`);
  } catch (error) {
    console.error(error);
    status.textContent = "Export fehlgeschlagen. Bitte erneut versuchen.";
  }
}

async function load() {
  try {
    const response = await fetch("./jjcb-results.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const rows = data.athletes.flatMap(athlete => athlete.results.map(result => ({
      ...result,
      age_category: ageCategoryLabel(result.age_category),
      weight_category: result.weight_category === "open" ? "Offen" : result.weight_category,
      athleteId: athlete.athlete_id,
      name: athlete.name,
      profileUrl: athlete.profile_url,
      search: normalize(`${athlete.name} ${result.competition ?? ""}`),
    })));
    rows.sort((a, b) => b.date.localeCompare(a.date) ||
      (a.competition ?? "").localeCompare(b.competition ?? "") || a.name.localeCompare(b.name));
    const currentYear = String(new Date().getFullYear());
    const years = new Set([currentYear, ...rows.map(row => row.date.slice(0, 4)).filter(Boolean)]);
    for (const value of [...years].sort((a, b) => b.localeCompare(a))) {
      year.add(new Option(value, value));
    }
    year.value = currentYear;
    includeUnplaced.checked = false;
    tournamentView.checked = true;
    query.disabled = false;
    year.disabled = false;
    includeUnplaced.disabled = false;
    groupBy.disabled = false;
    const update = () => render(matchingRows(rows));
    filters.addEventListener("input", update);
    groupBy.addEventListener("input", update);
    let kirbyCelebrated = false;
    query.addEventListener("input", () => {
      if (!/\bkirby\b/.test(normalize(query.value))) {
        kirbyCelebrated = false;
      } else if (!kirbyCelebrated && matchingRows(rows).some(row => /\bkirby\b/.test(normalize(row.name)))) {
        kirbyCelebrated = true;
        celebrateKirby();
      }
    });
    setupExports(rows);
    update();
  } catch (error) {
    console.error(error);
    status.textContent = "Ergebnisse konnten nicht geladen werden. Bitte die Seite neu laden.";
  }
}

filters.addEventListener("submit", event => event.preventDefault());
load();
