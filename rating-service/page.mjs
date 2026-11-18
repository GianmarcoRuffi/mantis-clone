export const page = `<!doctype html>
<html lang="it">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#f3f5ed" />
    <title>Classifica generale | Mantis</title>
    <style>
      :root {
        color-scheme: light;
        --canvas: #f3f5ed;
        --panel: #fff;
        --ink: #16251d;
        --muted: #526357;
        --line: #dce4d9;
        --forest: #102820;
        --accent: #c4f47b;
        --table-head: #f0f4ec;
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
      .site-header { background: var(--panel); border-bottom: 1px solid var(--line); }
      .brand {
        display: inline-flex;
        gap: .65rem;
        align-items: center;
        min-height: 4.25rem;
        font-weight: 800;
        font-size: 1.13rem;
        letter-spacing: -.04em;
        text-decoration: none;
      }
      .brand-mark {
        width: 2rem;
        height: 2rem;
        padding: .48rem;
        border-radius: .45rem;
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        background: var(--forest);
      }
      .brand-mark span { width: .22rem; border-radius: 1px; background: var(--accent); }
      .brand-mark span:nth-child(1) { height: 42%; }
      .brand-mark span:nth-child(2) { height: 70%; }
      .brand-mark span:nth-child(3) { height: 100%; }

      main { padding-block: clamp(1rem, 4vw, 2.5rem) 3.5rem; }
      .hero {
        position: relative;
        overflow: hidden;
        isolation: isolate;
        min-height: 15rem;
        display: grid;
        align-content: center;
        padding: clamp(1.5rem, 5.3vw, 3.6rem);
        border-radius: 1rem;
        background: var(--forest);
        color: #f5faef;
      }
      .hero p {
        margin: 0 0 .9rem;
        color: #d0efb1;
        font-size: .78rem;
        letter-spacing: .13em;
        font-weight: 750;
        text-transform: uppercase;
      }
      .hero h1 {
        margin: 0;
        font-size: clamp(2.25rem, 6.1vw, 4.8rem);
        line-height: .99;
        letter-spacing: -.07em;
        font-weight: 830;
      }
      .hero-art {
        position: absolute;
        z-index: -1;
        inset: 0 0 0 56%;
        color: var(--accent);
        mask-image: linear-gradient(90deg, transparent, black 30%);
        pointer-events: none;
      }
      .hero-art::before {
        content: "";
        position: absolute;
        inset: 0;
        background-image: radial-gradient(circle, #c4f47b45 1px, transparent 1px);
        background-size: 17px 17px;
      }
      .hero-art span {
        position: absolute;
        width: 26rem;
        height: 12rem;
        top: calc(50% - 6rem + var(--offset));
        right: -1.75rem;
        border: 1px solid #c4f47b55;
        border-radius: 9rem;
        transform: rotate(-34deg);
      }
      .hero-art span:nth-child(1) { --offset: -4rem; }
      .hero-art span:nth-child(2) { --offset: 0rem; border-color: #c4f47b91; }
      .hero-art span:nth-child(3) { --offset: 4rem; }

      .standings {
        margin-top: clamp(1rem, 3vw, 1.85rem);
        overflow-wrap: anywhere;
        border: 1px solid var(--line);
        border-radius: 1rem;
        background: var(--panel);
        box-shadow: 0 8px 28px #18311d08;
      }
      .tools {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
        padding: clamp(1rem, 3.2vw, 1.6rem) clamp(1rem, 4.5vw, 2rem);
      }
      .tools h2 { margin: 0; font-size: clamp(1.3rem, 3vw, 1.65rem); letter-spacing: -.055em; }
      .search { display: flex; gap: .55rem; flex-wrap: wrap; }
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
      th, td { padding: .85rem 1rem; text-align: left; }
      tr > :first-child { padding-inline-start: clamp(1rem, 4.5vw, 2rem); }
      tr > :last-child { padding-inline-end: clamp(1rem, 4.5vw, 2rem); }
      thead { background: var(--table-head); color: #394c3e; }
      thead th {
        border-block: 1px solid var(--line);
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
        padding: .2rem .35rem;
        border: 1px solid #dfe5db;
        border-radius: .38rem;
        background: #f1f4ee;
        font-size: .87rem;
        font-weight: 790;
      }
      .position[data-rank="1"] { background: #e2f6c8; border-color: #c5e3a5; }
      .position[data-rank="2"] { background: #e4efe9; border-color: #cadae0; }
      .position[data-rank="3"] { background: #f4ecdd; border-color: #e7d9bd; }
      .player-id { color: var(--muted); font-size: .84rem; font-weight: 500; }
      .mobile-id { display: none; }
      .rating { text-align: right; }
      tbody .rating { font-size: 1.13rem; font-weight: 810; letter-spacing: -.025em; }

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
        .brand { min-height: 3.55rem; }
        .hero { min-height: 11rem; }
        .hero-art { left: 58%; opacity: .6; }
        .hero-art span { right: -12rem; }
        .tools { align-items: stretch; flex-direction: column; gap: .75rem; }
        .search { flex-wrap: nowrap; }
        .position-col { width: 4.25rem; }
        .full-position { display: none; }
        .short-position { display: inline; }
        .rating-col { width: 4.5rem; }
        .id-col, .desktop-id { display: none; }
        .mobile-id { display: block; margin-top: .16rem; font-size: .74rem; }
        th, td { padding: .72rem .3rem; }
        tr > :first-child { padding-inline-start: 1rem; }
        thead th { letter-spacing: 0; }
        tbody .rating { font-size: 1rem; }
      }
    </style>
  </head>
  <body>
    <header class="site-header">
      <div class="frame">
        <a class="brand" href="/">
          <span class="brand-mark" aria-hidden="true"><span></span><span></span><span></span></span>
          Mantis
        </a>
      </div>
    </header>
    <main class="frame">
      <header class="hero">
        <p>Circuito amatoriale Yu-Gi-Oh!</p>
        <h1>Classifica generale</h1>
        <div class="hero-art" aria-hidden="true"><span></span><span></span><span></span></div>
      </header>

      <section class="standings" aria-labelledby="players-title">
        <header class="tools">
          <h2 id="players-title">Giocatori</h2>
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
        </header>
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
