# Windows rating publication plan

**Status (2026-12-03): pending.** `windows/start.mjs` uses the public default only to log `MANTIS_RATING_ORIGIN`; it does not assign the default to `RATING_SERVICE_URL`, which `publishRating` requires. Neither the proposed resolver nor its tests exist. The local mock, packaged Windows test and live fixture have not been verified in this audit.

**Goal:** pass the default rating URL to Next when no URL is configured, retaining configured values and existing token, payload and revision behavior. [Design](../specs/2026-11-30-rating-and-timer-design.md).

**Execution:** use `superpowers:executing-plans` or `superpowers:subagent-driven-development`.

## Constraints

- Keep tokens private. Use synthetic names and unique IDs for the single authorized live fixture; a successful submission persists publicly because the service has no deletion endpoint. Its removal requires the rating administrator.
- Do not send source or credentials to remote CI. For a live timeout, inspect the online revision and local pending receipt before any retry.

## 1. Resolve the URL

Files: `windows/rating-url.mjs`, `windows/start.mjs`, `windows/rating-url.test.mjs`, `windows/test-desktop-static.mjs`; preserve `tests/rating-publish-auth.test.ts`.

- [ ] Add tests for `resolveRatingServiceUrl(configured: string | undefined): string`: absent or empty uses `https://mantis-classifica.mantis-circuito.workers.dev`; any non-empty configured value is unchanged. Retain `parseRatingOrigin` rejection of invalid URLs; an invalid value must not silently fall back.
- [ ] Run `node --test windows/rating-url.test.mjs` and confirm the new tests fail before implementation.
- [ ] Implement the resolver and assign its result to `process.env.RATING_SERVICE_URL` after reading `classifica.json` and before logging the origin and starting Next. Extend the static launcher assertion.
- [ ] Run `node --test windows/rating-url.test.mjs windows/test-desktop-static.mjs` and `node --import tsx --test tests/rating-publish-auth.test.ts`; confirm 401/403 retry keeps the pending payload with the corrected token.

**Baseline:** on 2026-12-03 the existing Windows tests passed (20/20). The auth test failed in Prisma `db push` with an empty schema-engine error; with `RUST_LOG=info` it passed (2/2). The cause is unconfirmed; rerun and investigate if it recurs.

## 2. Local mock

- [ ] Create a fresh disposable SQLite database with a new path via `DATABASE_URL=file:/tmp/mantis-rating-e2e.db npx prisma migrate deploy`, preserving the temporary-ID triggers. Start Next with that database, an empty temporary `MANTIS_CONFIG_DIR`, `RATING_SERVICE_URL=http://127.0.0.1:4318` and `RATING_TOKEN=fixture`. Use a local Playwright Chromium executable.
- [ ] Run `node windows/test-tournament.mjs http://127.0.0.1:3000 create 4318`. Confirm `POST /tournaments`, the fixture Bearer token and an identical retry body; record the mock outcome and synthetic tournament ID only.

## 3. Windows 10 and live verification

- [ ] Use an existing suitable Windows 10 x64 VM or prepare a separate evaluation VM from the official Microsoft ISO; do not repurpose `.legacy-local/windows-lab`. Keep the disk in the session workspace without host-folder, clipboard or USB sharing. If setup reaches the license screen, have the user accept the terms and finish setup.
- [ ] Build the installer in the VM from a local source bundle excluding `.env`, `.git`, databases and credentials. In the disposable Windows profile configure the mock URL and `fixture` token in `classifica.json` (the launcher clears inherited rating variables), run `windows/test-tournament.mjs` against the loopback server and verify the success receipt. Separately test the resolver without a configured URL. The mock uses HTTP; the launcher's HTTPS-only popup-origin validation reports it invalid, so do not interpret that log as a publication assertion.
- [ ] For the authorized live test, have the user configure the valid token privately in the disposable profile and omit the URL. Publish one clearly named synthetic tournament with unique IDs; confirm success, public fixture and applied revision. Resolve ambiguous outcomes before retrying.
- [ ] Record only OS/build, HTTP outcome, synthetic tournament ID and applied revision; never record credentials or `.env` contents.
