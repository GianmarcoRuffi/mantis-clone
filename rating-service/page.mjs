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
      body { margin: 0; background: var(--canvas); color: var(--ink); }
      a { color: inherit; }
      button, input { font: inherit; }
      :focus-visible { outline: 3px solid #448129; outline-offset: 3px; }

      .frame {
        width: min(70rem, calc(100% - 2 * clamp(1rem, 4vw, 3rem)));
        margin-inline: auto;
      }
      .site-header {
        background: var(--forest);
        border-bottom: 3px solid #94c460;
        color: #f6f9ee;
      }
      .header-content {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(15rem, 23rem);
        align-items: center;
        gap: 1rem 2rem;
        padding-block: .9rem;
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

      main { padding-block: clamp(.5rem, 2vw, 1.1rem) 2rem; }
      .standings {
        overflow-wrap: anywhere;
        border: 1px solid var(--line);
        border-radius: .55rem;
        background: var(--panel);
      }
      .search { display: flex; gap: .45rem; min-width: 0; }
      .search-field { flex: 1 1 12rem; position: relative; min-width: 0; }
      .search-field svg {
        position: absolute;
        inset: .8rem auto auto .75rem;
        width: 1rem;
        height: 1rem;
        color: var(--muted);
        pointer-events: none;
      }
      .search-field input {
        width: 100%;
        min-height: 2.65rem;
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
        min-height: 2.65rem;
        padding: .45rem .9rem;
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
      .site-header :focus-visible { outline-color: var(--accent); }
      .button.secondary { border-color: #c6d2c3; background: var(--panel); color: var(--forest); }
      .button.secondary:hover { background: var(--table-head); }

      table {
        width: 100%;
        table-layout: fixed;
        border-collapse: collapse;
        font-variant-numeric: tabular-nums;
      }
      .position-col { width: 7rem; }
      .id-col { width: 36%; }
      .rating-col { width: 7.75rem; }
      th, td { padding: .57rem 1rem; text-align: left; }
      tr > :first-child { padding-inline-start: clamp(1rem, 4.5vw, 2rem); }
      tr > :last-child { padding-inline-end: clamp(1rem, 4.5vw, 2rem); }
      thead { background: var(--table-head); color: #394c3e; }
      tbody { line-height: 1.26; }
      thead th {
        border-bottom: 1px solid var(--line);
        font-size: .69rem;
        font-weight: 780;
        letter-spacing: .075em;
        text-transform: uppercase;
      }
      thead th:first-child { padding-inline-end: .25rem; white-space: nowrap; }
      tbody tr + tr { border-top: 1px solid var(--line); }
      tbody tr:hover { background: #f8faf6; }
      tbody th { font-weight: 720; }
      .short-position { display: none; }
      .position {
        display: inline-grid;
        place-items: center;
        min-width: 2.25rem;
        padding: .19rem .34rem;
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
      .player-id { color: var(--muted); font-size: .84rem; font-weight: 500; }
      .mobile-id { display: none; }
      .rating { text-align: right; }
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
        flex-wrap: wrap;
        justify-content: space-between;
        gap: .85rem;
        padding: .9rem clamp(1rem, 4.5vw, 2rem);
        border-top: 1px solid var(--line);
        color: var(--muted);
        font-size: .86rem;
      }
      .results-footer nav { display: flex; flex-wrap: wrap; gap: .45rem; }
      .reset { font-weight: 720; text-underline-offset: .2em; }
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }

      @media (max-width: 42rem) {
        .header-content {
          grid-template-columns: minmax(0, 1fr);
          gap: .65rem;
          padding-block: .63rem .7rem;
        }
        .position-col { width: 3.65rem; }
        .full-position { display: none; }
        .short-position { display: inline; }
        .rating-col { width: 4.25rem; }
        .id-col, .desktop-id { display: none; }
        .mobile-id { display: block; margin-top: .12rem; font-size: .74rem; }
        thead th { padding-block: .43rem; }
        th, td { padding: .43rem .3rem; }
        tr > :first-child { padding-inline-start: .65rem; }
        tr > :last-child { padding-inline-end: .65rem; }
        thead th { letter-spacing: 0; }
        tbody .rating { font-size: 1rem; }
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
      </div>
    </header>
    <main class="frame">
      <section class="standings" aria-labelledby="standings-title">
        <table aria-label="Classifica giocatori">
          <colgroup><col class="position-col" /><col /><col class="id-col" /><col class="rating-col" /></colgroup>
          <thead>
            <tr>
              <th scope="col" aria-label="Posizione">
                <span class="full-position" aria-hidden="true">Posizione</span>
                <span class="short-position" aria-hidden="true">Pos.</span>
              </th>
              <th scope="col">Giocatore</th>
              <th scope="col" class="desktop-id">ID</th>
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

        <footer class="results-footer" hidden>
          <span class="page-number"></span>
          <a class="reset" href="/" hidden>Azzera ricerca</a>
          <nav aria-label="Pagine della classifica"></nav>
        </footer>
      </section>
    </main>
    <script type="module">
      const pageSize = 50;
      const params = new URLSearchParams(location.search);
      const search = (params.get("q") ?? "").trim();
      const requested = params.get("page") ?? "1";
      const number = Number(requested);
      const currentPage = /^[0-9]+$/.test(requested) && number >= 1 &&
        Number.isSafeInteger(number * pageSize) ? number : 1;

      const input = document.querySelector("#query");
      const tableBody = document.querySelector("tbody");
      const state = document.querySelector(".state");
      const detail = state.querySelector("p");
      const statusTitle = state.querySelector("h3");
      const actions = state.querySelector(".state-actions");
      const footer = document.querySelector(".results-footer");
      const pageNumber = footer.querySelector(".page-number");
      const reset = footer.querySelector(".reset");
      const navigation = footer.querySelector("nav");

      input.value = search;
      input.form.addEventListener("submit", () => { input.value = input.value.trim(); });

      function queryFor(page) {
        const query = new URLSearchParams();
        if (search) query.set("q", search);
        if (page !== 1) query.set("page", page);
        return query.size ? "?" + query : "";
      }

      function link(label, href) {
        const element = document.createElement("a");
        element.className = "button secondary";
        element.textContent = label;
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

      function textElement(tag, className, value) {
        const element = document.createElement(tag);
        element.className = className;
        element.textContent = value;
        return element;
      }

      function renderRow(player) {
        const row = document.createElement("tr");
        const rank = textElement("span", "position", player.position);
        rank.dataset.rank = player.position;
        row.insertCell().append(rank);

        const name = textElement("th", "player-name", player.name);
        name.scope = "row";
        name.append(textElement("span", "player-id mobile-id", player.id));
        row.append(name);
        row.append(textElement("td", "player-id desktop-id", player.id));
        row.append(textElement("td", "rating", player.rating));
        return row;
      }

      function renderResults(rows) {
        tableBody.replaceChildren(...rows.slice(0, pageSize).map(renderRow));
        if (rows.length === 0) {
          if (currentPage > 1) {
            showState("Nessun giocatore in questa pagina", "", link("Torna alla prima pagina", "/" + queryFor(1)));
          } else if (search) {
            showState("Nessun giocatore trovato", "Prova un altro nome o ID.", link("Azzera ricerca", "/"));
          } else {
            showState("Nessun torneo pubblicato", "I giocatori compariranno dopo l’invio dei risultati del primo torneo.");
          }
          return;
        }

        state.hidden = true;
        const hasNext = rows.length > pageSize;
        const paginated = currentPage > 1 || hasNext;
        footer.hidden = !search && !paginated;
        pageNumber.hidden = !paginated;
        pageNumber.textContent = "Pagina " + currentPage;
        reset.hidden = !search;
        navigation.replaceChildren();
        navigation.hidden = !paginated;
        if (currentPage > 1) navigation.append(link("Precedente", "/" + queryFor(currentPage - 1)));
        if (hasNext) navigation.append(link("Successiva", "/" + queryFor(currentPage + 1)));
      }

      async function load() {
        tableBody.setAttribute("aria-busy", "true");
        footer.hidden = true;
        showState("Caricamento della classifica…");
        try {
          const response = await fetch("/ratings" + queryFor(currentPage));
          if (!response.ok) throw new Error("Classifica indisponibile");
          renderResults(await response.json());
        } catch {
          const retry = textElement("button", "button secondary", "Riprova");
          retry.type = "button";
          retry.addEventListener("click", load);
          showState("Classifica temporaneamente indisponibile", "", retry);
        } finally {
          tableBody.setAttribute("aria-busy", "false");
        }
      }

      load();
    </script>
  </body>
</html>
`
