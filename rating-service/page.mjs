export const page = `<!doctype html>
<html lang="it">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>Classifica generale</title>
    <style>
      body {
        font: 1rem system-ui;
        max-width: 54rem;
        margin: 3rem auto;
        padding: 1rem;
      }
      td,
      th {
        padding: 0.5rem;
        text-align: left;
      }
      table {
        width: 100%;
      }
    </style>
  </head>
  <body>
    <h1>Classifica generale</h1>
    <form>
      <label>Nome o ID <input name="q" /></label><button>Cerca</button>
    </form>
    <table>
      <thead>
        <tr>
          <th>Posizione</th>
          <th>ID</th>
          <th>Nome</th>
          <th>Rating</th>
        </tr>
      </thead>
      <tbody></tbody>
    </table>
    <nav></nav>
    <script type="module">
      const p = new URLSearchParams(location.search);
      document.querySelector("input").value = p.get("q") || "";
      const r = await fetch("/ratings?" + p);
      if (r.ok) {
        const rows = await r.json();
        for (const row of rows.slice(0, 50)) {
          let tr = document.querySelector("tbody").insertRow();
          for (const k of ["position", "id", "name", "rating"])
            tr.insertCell().textContent = row[k];
        }
        const n = Number(p.get("page")) || 1;
        for (const [label, index] of [
          ["Precedente", n - 1],
          ["Successiva", n + 1],
        ]) {
          if (index < 1 || (index > n && rows.length <= 50)) continue;
          let a = document.createElement("a");
          p.set("page", index);
          a.href = "?" + p;
          a.textContent = label + " ";
          document.querySelector("nav").append(a);
        }
      } else
        document.querySelector("nav").textContent =
          "Classifica temporaneamente indisponibile";
    </script>
  </body>
</html>
`
