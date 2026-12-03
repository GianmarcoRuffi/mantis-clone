# Tournament timer tabs plan

**Status (2026-12-03): pending.** The shared provider still renders a non-interactive floating indicator; `TournamentTimerTabs` and `updateTimerEndsAt` do not exist. Timer switching, editing and Windows verification remain to be implemented and tested.

**Goal:** switch between tournament and full-size timer within Mantis, edit the active duration inline, and preserve the shared absolute deadline. [Design](../specs/2026-11-30-rating-and-timer-design.md).

**Execution:** use `superpowers:executing-plans` or `superpowers:subagent-driven-development`.

## Constraints

No popups, secondary windows, external browser or new dependencies. Keep 1–240 whole-minute validation, the shared absolute deadline across routes, tournament association and one alarm per expiry. Extending an expired timer must allow one alarm at the new expiry.

## 1. Internal tabs

Files: create `src/components/tournament-timer-tabs.tsx`; update `src/app/layout.tsx`, `src/components/tournament-timer-provider.tsx`, `src/app/timer/page.tsx`, `windows/test-tournament.mjs` and `tests/tournament-timer.test.ts`.

- [ ] Extend the browser flow: no Timer tab before a timer exists; after starting, switch to tournament and back without a popup, retaining the original deadline while displayed time advances. Replace the test requiring the old floating indicator.
- [ ] Confirm the new browser assertions fail, then render `TournamentTimerTabs` inside the provider in the root layout. Link to the active tournament and `/timer?tournamentId=...&endsAt=...`; keep the provider as sole owner of state. Remove the old indicator and redundant return link.
- [ ] Run the browser flow and `node --import tsx --test tests/tournament-timer.test.ts`.

## 2. Inline editor

Files: `src/components/tournament-timer-provider.tsx`, `src/components/countdown-timer.tsx`, `src/app/timer/page.tsx`, `windows/test-tournament.mjs`, `tests/tournament-timer.test.ts`.

- [ ] Add browser assertions and confirm they fail before implementation: save a valid duration and verify the displayed time, Timer tab and URL share the new deadline. Reject `0`, `1.5` and `241` without changing it; after expiry verify one alarm at the new expiry.
- [ ] Add `updateTimerEndsAt(endsAt: number): void` to the provider and reset the one-shot alarm state. Activate an inline minutes field from the countdown; on valid save use `isValidTimerDuration`, update the absolute deadline and replace the timer URL query. Stay on the timer view.
- [ ] Run the browser flow and `node --import tsx --test tests/tournament-timer.test.ts`; verify editing, expiry and route persistence.

**Browser setup:** use the disposable SQLite-backed Next server and mock service in the [rating plan](2026-11-30-rating-publishing.md#2-local-mock); run `node windows/test-tournament.mjs http://127.0.0.1:3000 create 4318`.

**Baseline:** the existing timer tests passed (7/7) on 2026-12-03; they do not cover the proposed tabs or editor.

## 3. Windows 10

- [ ] After the [rating plan's Windows VM](2026-11-30-rating-publishing.md#3-windows-10-and-live-verification) is ready, run the packaged app and drive its loopback server with Playwright Edge via `MANTIS_TEST_BROWSER`. Verify start, switch, edit and return while the countdown continues.
- [ ] Record OS/build and PASS/FAIL for switching and editing. Do not send this worktree or credentials to remote CI.
