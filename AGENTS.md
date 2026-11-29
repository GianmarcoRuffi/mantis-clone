<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Repository context

This repository is the standalone Mantis 2.0 application; run npm commands from this
root. The original Windows application and Access database are kept separately in the
local sibling archive `../mantis-old/Mantis/`. That archive and its optional
`../mantis-old/.mdbtools-local/` tools are not tracked here and are not required for
the app build or runtime.

Legacy-only import tools may use the sibling archive by default. Use `--mdb` where
available or `MANTIS_MDB_PATH` for an explicit source path; missing optional legacy
data should be reported clearly, never replaced with an empty or fabricated source.

Start with `README.md` for setup, `docs/agenti/torneo.md` for tournament behavior,
`docs/agenti/windows.md` for desktop distribution, and
`docs/LEGACY-DECOMPILATION.md` for the scope and limits of legacy comparisons.
