export const page = `<!doctype html>
<html lang="it">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#102820" />
    <title>Classifica generale | Mantis</title>
    <style>
      :root {
        color-scheme: light;
        --canvas: #f4f5ec;
        --panel: #fdfdf8;
        --ink: #16251d;
        --muted: #526357;
        --line: #dce4d9;
        --forest: #102820;
        --accent: #c4f47b;
        --table-head: #eaf0e5;
        font: 1rem/1.5 system-ui, sans-serif;
      }

      *, *::before, *::after { box-sizing: border-box; }
      [hidden] { display: none !important; }
      body {
        display: flex;
        flex-direction: column;
        height: 100vh;
        height: 100dvh;
        margin: 0;
        background: var(--canvas);
        color: var(--ink);
      }
      a { color: inherit; }
      button, input { font: inherit; }
      :focus-visible { outline: 3px solid #448129; outline-offset: 3px; }

      .frame {
        width: min(48rem, calc(100% - 1.5rem));
        margin-inline: auto;
      }
      .site-header {
        flex: none;
        background: var(--forest);
        border-bottom: 3px solid #94c460;
        color: #f6f9ee;
      }
      .header-content {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(19rem, 25rem);
        align-items: center;
        gap: .55rem 1rem;
        padding-block: .7rem;
      }
      .heading {
        display: flex;
        align-items: center;
        gap: .7rem;
      }
      .heading h1 {
        margin: 0;
        font-size: clamp(1.3rem, 3vw, 1.85rem);
        line-height: 1.15;
        font-weight: 800;
        letter-spacing: -.048em;
      }
      .heading p {
        margin: .13rem 0 0;
        color: #c2d9bb;
        font-size: .82rem;
      }
      .brand-mark {
        display: flex;
        flex: 0 0 2.35rem;
        align-items: flex-end;
        justify-content: space-between;
        height: 2.35rem;
        padding: .55rem;
        border: 1px solid #5c785b;
        border-radius: .45rem;
        background: #244335;
      }
      .brand-mark span { width: .24rem; border-radius: 1px; background: var(--accent); }
      .brand-mark span:nth-child(1) { height: 42%; }
      .brand-mark span:nth-child(2) { height: 70%; }
      .brand-mark span:nth-child(3) { height: 100%; }

      main { flex: 1 0 0; min-height: 0; padding-block: .65rem; }
      .standings {
        overflow-wrap: anywhere;
        box-shadow: 0 .35rem 1.1rem #273d2a0d;
        border: 1px solid var(--line);
        border-radius: .55rem;
        background: var(--panel);
      }
      .toolbar, .search { display: flex; gap: .4rem; min-width: 0; }
      .search { flex: 1; }
      .search-field { flex: 1 1 12rem; position: relative; min-width: 0; }
      .search-field svg {
        position: absolute;
        inset: .72rem auto auto .75rem;
        width: 1rem;
        height: 1rem;
        color: var(--muted);
        pointer-events: none;
      }
      .search-field input {
        width: 100%;
        min-height: 2.45rem;
        padding: .5rem .7rem .5rem 2.15rem;
        border: 1px solid #becbbc;
        border-radius: .5rem;
        background: #f9faf7;
        color: var(--ink);
      }
      .search-field input::placeholder { color: var(--muted); }
      .button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 2.45rem;
        padding: .35rem .75rem;
        border: 1px solid transparent;
        border-radius: .5rem;
        background: var(--forest);
        color: #fff;
        font-weight: 720;
        text-decoration: none;
        cursor: pointer;
      }
      .button:hover { background: #2c4937; }
      .search .button { background: var(--accent); color: var(--forest); }
      .search .button:hover { background: #d6fa9f; }
      #export-pdf {
        flex: none;
        border-color: #669072;
        background: #254437;
        white-space: nowrap;
        font-size: .88rem;
      }
      #export-pdf:hover { background: #365945; }
      #export-pdf:disabled { cursor: wait; opacity: .7; }
      .export-status {
        grid-column: 1 / -1;
        margin: 0;
        color: #e0ecd9;
        font-size: .8rem;
      }
      .export-status:empty { display: none; }
      .site-header :focus-visible { outline-color: var(--accent); }
      .button.secondary { border-color: #c6d2c3; background: var(--panel); color: var(--forest); }
      .button.secondary:hover { background: var(--table-head); }

      table {
        width: 100%;
        table-layout: fixed;
        border-collapse: collapse;
        font-variant-numeric: tabular-nums;
      }
      .standings { --row-height: 2.35rem; }
      .position-col { width: 4.2rem; }
      .id-col { width: 13.2rem; }
      .rating-col { width: 5rem; }
      th, td { padding: 0 .52rem; text-align: left; }
      tr > :first-child { padding-inline-start: .65rem; }
      tr > :last-child { padding-inline-end: .65rem; }
      thead { background: var(--table-head); color: #394c3e; }
      tbody { line-height: 1.26; }
      thead th {
        height: 2rem;
        border-bottom: 1px solid var(--line);
        font-size: .69rem;
        font-weight: 780;
        letter-spacing: .075em;
        text-transform: uppercase;
      }
      tbody tr { height: var(--row-height); }
      tbody td, tbody th { box-shadow: 0 -1px var(--line) inset; }
      tbody tr:last-child td, tbody tr:last-child th { box-shadow: none; }
      tbody tr:nth-child(even) { background: #f7f9f2; }
      tbody tr:hover { background: #eef4e9; }
      tbody th { font-weight: 720; }
      .position {
        display: inline-grid;
        place-items: center;
        min-width: 1.85rem;
        padding: .16rem .24rem;
        border-inline-start: 2px solid transparent;
        border-radius: .2rem;
        font-size: .87rem;
        font-weight: 790;
      }
      .position[data-rank="1"], .position[data-rank="2"], .position[data-rank="3"] {
        border-inline-start-color: #599344;
        background: #e5efda;
        color: #264a2c;
      }
      .player-id { color: var(--muted); font-size: .81rem; font-weight: 500; }
      .clip {
        display: block;
        width: 100%;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      button.clip {
        padding: 0;
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        cursor: pointer;
        text-align: left;
        text-decoration: underline dotted;
        text-underline-offset: .18em;
      }
      .rating { text-align: right; white-space: nowrap; }
      dialog {
        width: min(25rem, calc(100% - 2rem));
        padding: 1.25rem;
        border: 1px solid var(--line);
        border-radius: .65rem;
        background: var(--panel);
        color: var(--ink);
      }
      dialog::backdrop { background: #10282099; }
      dialog h2 { margin-top: 0; font-size: 1.15rem; }
      dialog p { overflow-wrap: anywhere; }
      tbody .rating { font-size: 1.06rem; font-weight: 810; letter-spacing: -.025em; }

      .state { padding: clamp(2rem, 6vw, 3.45rem) 1.25rem; text-align: center; }
      .state-mark {
        display: inline-grid;
        place-items: center;
        width: 2.7rem;
        height: 2.7rem;
        border-radius: .65rem;
        background: #e9f2e1;
        color: #2d5236;
      }
      .state-mark svg { width: 1.35rem; height: 1.35rem; }
      .state h3 { margin: .65rem 0 .23rem; font-size: 1.2rem; letter-spacing: -.025em; }
      .state p { margin: 0 auto; max-width: 35ch; color: var(--muted); }
      .state-actions { margin-top: .95rem; }
      .results-footer {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: .2rem .55rem;
        min-height: 3.1rem;
        padding: .35rem .55rem;
        border-top: 1px solid var(--line);
        color: var(--muted);
        font-size: .8rem;
      }
      .results-footer.is-empty { visibility: hidden; border-top-color: transparent; }
      .results-footer nav {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: .18rem;
      }
      .page-link {
        display: grid;
        place-items: center;
        min-width: 1.95rem;
        min-height: 1.95rem;
        padding-inline: .2rem;
        border: 1px solid transparent;
        border-radius: 1.15rem;
        color: var(--forest);
        font-weight: 720;
        text-decoration: none;
        font-variant-numeric: tabular-nums;
      }
      a.page-link:hover { border-color: var(--line); background: var(--table-head); }
      .page-link[aria-current] { background: var(--forest); color: #fff; }
      .page-link[aria-disabled] { color: #647367; }
      .ellipsis { width: .85rem; text-align: center; }
      .reset { font-weight: 720; text-underline-offset: .2em; }
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }

      @media (max-width: 41rem) {
        .header-content {
          grid-template-columns: minmax(0, 1fr);
          padding-block: .52rem .6rem;
        }
        .position-col { width: 2.65rem; }
        .id-col { width: 4.75rem; }
        .rating-col { width: 3.75rem; }
        th, td { padding-inline: .25rem; }
        tr > :first-child { padding-inline-start: .36rem; }
        tr > :last-child { padding-inline-end: .4rem; }
        .player-id { font-size: .71rem; }
        thead th { letter-spacing: 0; }
        tbody th { font-size: .875rem; }
        tbody .rating { font-size: .95rem; }
        .page-link { min-width: 1.65rem; }
      }
      @media (max-width: 22rem) {
        .search-field svg { display: none; }
        .search-field input { padding-inline-start: .6rem; }
      }
    </style>
  </head>
  <body>
    <header class="site-header">
      <div class="frame header-content">
        <div class="heading">
          <span class="brand-mark" aria-hidden="true"><span></span><span></span><span></span></span>
          <div>
            <h1 id="standings-title">Classifica generale</h1>
            <p>Giocatori Goat Format</p>
          </div>
        </div>
        <div class="toolbar">
          <form class="search" action="/" role="search">
            <div class="search-field">
              <label class="sr-only" for="query">Nome o ID</label>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>
              </svg>
              <input type="search" name="q" id="query" placeholder="Nome o ID" />
            </div>
            <button class="button">Cerca</button>
          </form>
          <button class="button" type="button" id="export-pdf">Scarica PDF</button>
        </div>
        <p class="export-status" role="status"></p>
      </div>
    </header>
    <main class="frame">
      <section class="standings" aria-labelledby="standings-title">
        <table aria-label="Classifica giocatori">
          <colgroup><col class="position-col" /><col class="id-col" /><col /><col class="rating-col" /></colgroup>
          <thead>
            <tr>
              <th scope="col" aria-label="Posizione">Pos.</th>
              <th scope="col">ID</th>
              <th scope="col">Giocatore</th>
              <th scope="col" class="rating">Rating</th>
            </tr>
          </thead>
          <tbody aria-busy="true"></tbody>
        </table>

        <div class="state">
          <div role="status">
            <span class="state-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 16v-3m4 3V8m4 8v-5"/>
              </svg>
            </span>
            <h3>Caricamento della classifica…</h3>
            <p hidden></p>
          </div>
          <div class="state-actions" hidden></div>
        </div>
        <noscript><p class="state">Attiva JavaScript per visualizzare la classifica.</p></noscript>

        <footer class="results-footer is-empty">
          <span class="sr-only page-number" role="status"></span>
          <a class="reset" href="/" hidden>Azzera ricerca</a>
          <nav aria-label="Pagine della classifica"></nav>
        </footer>
      </section>
    </main>
    <dialog id="player-detail" aria-labelledby="detail-title">
      <h2 id="detail-title"></h2>
      <p></p>
      <form method="dialog"><button class="button secondary">Chiudi</button></form>
    </dialog>
    <script type="module">
      const input = document.querySelector("#query");
      const main = document.querySelector("main");
      const standings = document.querySelector(".standings");
      const tableHead = document.querySelector("thead");
      const tableBody = document.querySelector("tbody");
      const state = document.querySelector(".state");
      const detail = state.querySelector("p");
      const statusTitle = state.querySelector("h3");
      const actions = state.querySelector(".state-actions");
      const footer = document.querySelector(".results-footer");
      const pageNumber = footer.querySelector(".page-number");
      const reset = footer.querySelector(".reset");
      const navigation = footer.querySelector("nav");
      const playerDetail = document.querySelector("#player-detail");
      const exportButton = document.querySelector("#export-pdf");
      const exportStatus = document.querySelector(".export-status");

      let request = null;
      let loadedKey = "";
      let frame = 0;
      let previousSearch = null;

      function readView() {
        const params = new URLSearchParams(location.search);
        const requested = location.hash.slice(1) || params.get("page") || "1";
        const number = Number(requested);
        return {
          search: (params.get("q") ?? "").trim(),
          page: /^[0-9]+$/.test(requested) && number >= 1
            ? Math.min(number, Math.floor(Number.MAX_SAFE_INTEGER / 50))
            : 1,
        };
      }

      function urlFor(search, page) {
        const params = new URLSearchParams();
        if (search) params.set("q", search);
        return (params.size ? "/?" + params : "/") + "#" + page;
      }

      function replaceUrl(view, page) {
        const url = urlFor(view.search, page);
        if (location.pathname + location.search + location.hash !== url) {
          history.replaceState(null, "", url);
        }
      }

      function pageSize() {
        const rowHeight = parseFloat(getComputedStyle(standings).getPropertyValue("--row-height"))
          * parseFloat(getComputedStyle(document.documentElement).fontSize);
        const bottom = main.getBoundingClientRect().bottom;
        const bottomPadding = parseFloat(getComputedStyle(main).paddingBottom);
        const usableHeight = bottom - bottomPadding - tableHead.getBoundingClientRect().bottom
          - footer.getBoundingClientRect().height - 2;
        return Math.min(50, Math.max(1, Math.floor(usableHeight / rowHeight)));
      }

      function textElement(tag, className, value) {
        const element = document.createElement(tag);
        element.className = className;
        element.textContent = value;
        return element;
      }

      function link(label, href, className = "button secondary") {
        const element = textElement("a", className, label);
        element.href = href;
        return element;
      }

      function showState(title, message = "", action) {
        state.hidden = false;
        statusTitle.textContent = title;
        detail.textContent = message;
        detail.hidden = !message;
        actions.replaceChildren(...(action ? [action] : []));
        actions.hidden = !action;
      }

      function renderRow(player) {
        const row = document.createElement("tr");
        const rank = textElement("span", "position", player.position);
        rank.dataset.rank = player.position;
        row.insertCell().append(rank);

        const id = row.insertCell();
        id.className = "player-id";
        id.append(textElement("span", "clip", player.id));

        const name = document.createElement("th");
        name.scope = "row";
        name.append(textElement("span", "clip", player.name));
        row.append(name);
        row.append(textElement("td", "rating", player.rating));
        return row;
      }

      function addDisclosures() {
        for (const label of tableBody.querySelectorAll("span.clip")) {
          if (label.scrollWidth <= label.clientWidth) continue;
          const button = textElement("button", "clip", label.textContent);
          button.type = "button";
          button.setAttribute("aria-haspopup", "dialog");
          const field = label.closest("th") ? "Giocatore" : "ID";
          button.addEventListener("click", () => {
            playerDetail.querySelector("h2").textContent = field;
            playerDetail.querySelector("p").textContent = label.textContent;
            playerDetail.showModal();
          });
          label.replaceWith(button);
        }
      }

      function pageArrow(label, arrow, search, target, disabled) {
        const control = disabled
          ? textElement("span", "page-link", arrow)
          : link(arrow, urlFor(search, target), "page-link");
        control.setAttribute("aria-label", label);
        if (disabled) control.setAttribute("aria-disabled", "true");
        return control;
      }

      function renderNavigation(view, lastPage, restoreFocus) {
        const selected = view.page;
        const pages = lastPage <= 7
          ? Array.from({ length: lastPage }, (_, index) => index + 1)
          : [...new Set([1, Math.max(1, selected - 1), selected, Math.min(lastPage, selected + 1), lastPage])]
            .sort((left, right) => left - right);

        navigation.replaceChildren(pageArrow("Precedente", "‹", view.search, selected - 1, selected === 1));
        let previous = 0;
        for (const page of pages) {
          if (page === previous + 2) navigation.append(link(page - 1, urlFor(view.search, page - 1), "page-link"));
          if (page > previous + 2) {
            const ellipsis = textElement("span", "ellipsis", "…");
            ellipsis.setAttribute("aria-hidden", "true");
            navigation.append(ellipsis);
          }
          const control = link(page, urlFor(view.search, page), "page-link");
          if (page === selected) control.setAttribute("aria-current", "page");
          navigation.append(control);
          previous = page;
        }
        navigation.append(pageArrow("Successiva", "›", view.search, selected + 1, selected === lastPage));
        reset.hidden = !view.search;
        footer.classList.remove("is-empty");
        pageNumber.textContent = "Pagina " + selected + " di " + lastPage;
        if (restoreFocus) navigation.querySelector("[aria-current]")?.focus();
      }

      function renderResults(rows, view, lastPage, restoreNavigationFocus) {
        tableBody.replaceChildren(...rows.map(renderRow));
        if (rows.length) {
          state.hidden = true;
          addDisclosures();
          renderNavigation(view, lastPage, restoreNavigationFocus);
          return;
        }

        footer.classList.add("is-empty");
        if (view.search) {
          showState("Nessun giocatore trovato", "Prova un altro nome o ID.", link("Azzera ricerca", "/#1"));
        } else {
          showState("Nessun torneo pubblicato", "I giocatori compariranno dopo l’invio dei risultati del primo torneo.");
        }
      }

      async function load(force = false) {
        const view = readView();
        replaceUrl(view, view.page);
        if (view.search !== previousSearch) {
          input.value = view.search;
          previousSearch = view.search;
        }
        const size = pageSize();
        const key = urlFor(view.search, view.page) + "/" + size;
        if (!force && key === loadedKey) {
          addDisclosures();
          return;
        }
        loadedKey = key;

        const restoreNavigationFocus = navigation.contains(document.activeElement);
        request?.abort();
        const controller = new AbortController();
        request = controller;
        tableBody.replaceChildren();
        tableBody.setAttribute("aria-busy", "true");
        footer.classList.add("is-empty");
        showState("Caricamento della classifica…");

        try {
          for (;;) {
            const query = new URLSearchParams({ page: view.page, pageSize: size });
            if (view.search) query.set("q", view.search);
            const response = await fetch("/ratings?" + query, { signal: controller.signal });
            if (!response.ok) throw new Error("Classifica indisponibile");
            const { rows, total } = await response.json();
            if (controller.signal.aborted || urlFor(view.search, view.page) !== location.pathname + location.search + location.hash) return;
            if (!Array.isArray(rows) || !Number.isSafeInteger(total) || total < 0) {
              throw new Error("Classifica non valida");
            }
            const lastPage = Math.max(1, Math.ceil(total / size));
            if (view.page <= lastPage) {
              renderResults(rows, view, lastPage, restoreNavigationFocus);
              break;
            }
            view.page = lastPage;
            loadedKey = urlFor(view.search, view.page) + "/" + size;
            replaceUrl(view, view.page);
          }
        } catch {
          if (controller.signal.aborted) return;
          const retry = textElement("button", "button secondary", "Riprova");
          retry.type = "button";
          retry.addEventListener("click", () => load(true));
          showState("Classifica temporaneamente indisponibile", "", retry);
        } finally {
          if (request === controller) tableBody.setAttribute("aria-busy", "false");
        }
      }

      function scheduleLoad() {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => load());
      }

      input.form.addEventListener("submit", (event) => {
        event.preventDefault();
        const search = input.value.trim();
        input.value = search;
        const url = urlFor(search, 1);
        if (location.pathname + location.search + location.hash !== url) {
          history.pushState(null, "", url);
        }
        load(true);
      });
      addEventListener("popstate", scheduleLoad);
      addEventListener("hashchange", scheduleLoad);
      const layout = new ResizeObserver(scheduleLoad);
      for (const element of [main, tableHead, footer]) layout.observe(element);

      exportButton.addEventListener("click", async () => {
        exportButton.disabled = true;
        exportStatus.textContent = "Preparazione PDF…";
        try {
          const { downloadRatingsPdf } = await import("/assets/ratings-pdf.mjs");
          await downloadRatingsPdf();
          exportStatus.textContent = "PDF pronto.";
        } catch {
          exportStatus.textContent = "Download non riuscito. Riprova.";
        } finally {
          exportButton.disabled = false;
        }
      });

      load();
    </script>
  </body>
</html>
`
