# Fixing Windows rating publication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure the Windows app passes a working rating-service URL to Next when the organizer has not configured a custom URL, then verify the send path with mock data and the authorized live fixture.

**Architecture:** Resolve the service URL in the Windows launcher after loading the organizer's `classifica.json`. Preserve any non-empty configured URL and supply the existing public default when it is absent. Keep token loading, server action, and payload/revision semantics unchanged.

**Tech Stack:** Node.js ESM, Next.js server actions, Prisma, Node test runner, Playwright.

**Spec:** [2026-11-30-rating-and-timer-design.md](../specs/2026-11-30-rating-and-timer-design.md)

## Global Constraints

- Never print, commit, or upload the rating token; the existing local token configuration remains authoritative.
- Use only synthetic player names and unique synthetic identifiers for the one authorized live tournament.
- The live service has no tournament deletion endpoint; treat a successful fixture as persistent public data.
- Do not upload source code or credentials to a remote CI service for Windows testing.

## Review Focus

- Missing or empty URL must use `https://mantis-classifica.mantis-circuito.workers.dev`; test both in `windows/rating-url.test.mjs`.
- A configured non-empty URL must win over the default; test in `windows/rating-url.test.mjs`.
- Invalid configured URLs must not silently fall back; retain `parseRatingOrigin` rejection tests.
- 401/403 retry must continue to reuse the pending payload with the corrected token; retain `tests/rating-publish-auth.test.ts`.
- A live timeout must not be blindly retried, as it may have committed; check the public revision and local pending receipt first during the manual live test.

---

### Task 1: Resolve and pass the Windows rating URL

**Files:**
- Modify: `windows/rating-url.mjs`
- Modify: `windows/start.mjs`
- Test: `windows/rating-url.test.mjs`
- Test: `windows/test-desktop-static.mjs`

**Interfaces:**
- Produces: `resolveRatingServiceUrl(configured: string | undefined): string` in `windows/rating-url.mjs`; it returns a non-empty configured value unchanged or the existing public default.
- `windows/start.mjs` assigns the resolver result to `process.env.RATING_SERVICE_URL` after loading the config file and before starting Next.

- [ ] **Step 1: Write failing resolver tests**

Add tests that an absent and empty value return the exact public default, while configured valid and invalid non-empty values are retained unchanged. Keep the existing origin validation tests to ensure an invalid URL still fails validation rather than silently using the default.

- [ ] **Step 2: Run the focused test and confirm it fails**

Run: `node --test windows/rating-url.test.mjs`
Expected: FAIL because `resolveRatingServiceUrl` is not exported.

- [ ] **Step 3: Implement the resolver and launcher assignment**

Define the Windows default in `windows/rating-url.mjs`; use it from `start.mjs` after reading `classifica.json`. Extend the static launcher test to assert the resolved URL is assigned before `MANTIS_RATING_ORIGIN` is logged.

- [ ] **Step 4: Run Windows launcher and auth regression tests**

Run: `node --test windows/rating-url.test.mjs windows/test-desktop-static.mjs`
Run: `node --import tsx --test tests/rating-publish-auth.test.ts`
Expected: PASS; existing 401/403 pending-payload retry behavior remains unchanged.

### Task 2: Verify mock publication

**Files:**
- Verify: `windows/test-tournament.mjs`
- Verify: `src/lib/publish-rating.ts`
- No token or fixture data is added to the repository.

- [ ] **Step 1: Run the existing end-to-end mock-service flow**

Prepare a fresh SQLite database with `DATABASE_URL=file:/tmp/mantis-rating-e2e.db npx prisma db push --schema prisma/schema.prisma --skip-generate`. Start Next with `DATABASE_URL=file:/tmp/mantis-rating-e2e.db`, `MANTIS_CONFIG_DIR` set to an empty temporary directory, `RATING_SERVICE_URL=http://127.0.0.1:4318`, and `RATING_TOKEN=fixture`; then run `node windows/test-tournament.mjs http://127.0.0.1:3000 create 4318`. Confirm the request is `POST /tournaments`, authorization is exactly the mock fixture token, and the retry sends the identical body.

- [ ] **Step 2: Record the mock result without secrets**

Record only the mock HTTP outcome and the synthetic tournament identifier used by the local test. Do not record real credentials or `.env` contents. The one public fixture is reserved for Task 3 in the Windows VM.

### Task 3: Prepare and test the Windows 10 app

**Files:**
- Verify: a separate local Windows 10 x64 VM
- Verify: `windows/start.mjs`
- Verify: `windows/test-tournament.mjs`

- [ ] **Step 1: Prepare a clean local Windows 10 VM**

Check for an existing usable Windows 10 VM. Do not repurpose `.legacy-local/windows-lab`, which is a separate legacy/offline lab. If none exists, stage a new local x64 evaluation VM using the official Microsoft ISO, with its disk under the session workspace and no host-folder, clipboard, or USB sharing. Stop at the Windows license screen and ask the user to accept the terms and finish the initial setup; do not accept them on the user's behalf.

- [ ] **Step 2: Run the mock flow through the Windows app**

Build the installer inside the VM from a local source bundle that excludes `.env`, `.git`, databases, and credentials. For the mock run, configure the disposable profile with `RATING_SERVICE_URL=http://127.0.0.1:4318` and `RATING_TOKEN=fixture`; run `windows/test-tournament.mjs` against the packaged app's loopback server and local mock service, confirming the UI receives a success receipt. Separately run the resolver test with no configured URL to prove the public default is selected. Do not inspect or record any real token.

- [ ] **Step 3: Send the one authorized live fixture from Windows 10**

Ask the user to enter/configure the valid token in the disposable Windows profile without relaying it in chat, and leave `RATING_SERVICE_URL` absent so the launcher uses the public default. Publish one clearly named tournament with only synthetic players and unique IDs. Confirm the UI reports success and the public rating endpoint shows the fixture and applied revision. Do not repeat an ambiguous request until the online revision and local pending receipt have been checked.

- [ ] **Step 4: Record the result without secrets**

Record only HTTP outcome, applied revision, synthetic tournament identifier, and Windows build. Do not record credentials or `.env` contents. State explicitly that removal requires the rating administrator.
