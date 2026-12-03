# Adding switchable tournament timer tabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let tournament staff switch between tournament management and the full-size running timer without popups, while editing an active timer in the timer view.

**Architecture:** Keep the existing shared timer provider and absolute `endsAt` state. Replace its non-interactive floating indicator with two in-app navigation tabs, and let the full-size timer expose an inline editor that updates the shared deadline without restarting the timer provider.

**Tech Stack:** Next.js App Router, React, TypeScript, Tailwind CSS, Node test runner, Playwright.

**Spec:** [2026-11-30-rating-and-timer-design.md](../specs/2026-11-30-rating-and-timer-design.md)

## Global Constraints

- Do not create popups, secondary windows, or external-browser navigation for the timer.
- Keep the timer deadline shared across internal route changes and use the existing 1–240 whole-minute validation.
- Keep the countdown based on an absolute deadline and keep the alarm one-shot for each expiry.
- Do not add a dependency for tabs, dialogs, or testing.

## Review Focus

- Switching to tournament management and back must not reset the remaining time; cover in `windows/test-tournament.mjs`.
- Editing an active timer must update the shared deadline and remain visible after switching tabs; cover in `windows/test-tournament.mjs`.
- Invalid durations (fractional, less than 1, or greater than 240) must not change the active deadline; cover through the editor validation path and existing `tests/tournament-timer.test.ts`.
- Extending an expired timer must allow its alarm to play once at the new expiry; cover the alarm behavior in the timer integration test.
- No timer tab may appear before a timer exists, and the timer route must retain its tournament association; cover in the timer integration test.

---

### Task 1: Add internal tournament and timer tabs

**Files:**
- Create: `src/components/tournament-timer-tabs.tsx`
- Modify: `src/app/layout.tsx`
- Modify: `src/components/tournament-timer-provider.tsx`
- Modify: `src/app/timer/page.tsx`
- Test: `windows/test-tournament.mjs`
- Test: `tests/tournament-timer.test.ts`

**Interfaces:**
- `TournamentTimerTabs` consumes `useTournamentTimer()` and renders links to the active tournament and `/timer?tournamentId=...&endsAt=...` only while an active timer exists.
- The provider remains the sole owner of timer state; route changes do not replace or recreate it.

- [ ] **Step 1: Add failing browser-flow assertions**

Extend the timer flow in `windows/test-tournament.mjs`: assert no Timer tab exists before starting; after starting, record the absolute deadline, switch to the tournament tab, return to Timer, and assert the original deadline remains and the displayed seconds have advanced. Assert no popup was opened. Replace the old source assertion in `tests/tournament-timer.test.ts` that requires the floating pointer-disabled indicator with assertions for the new tabs.

- [ ] **Step 2: Run the focused browser flow and confirm it fails**

Run `node windows/test-tournament.mjs http://127.0.0.1:3000 create 4318` against the disposable SQLite-backed Next server and isolated config described in the rating-publication plan.
Expected: FAIL because the internal tabs are not present.

- [ ] **Step 3: Implement the internal tabs**

Render the client tab component inside `TournamentTimerProvider` in the root layout. Link the tournament tab to the active timer's tournament and the timer tab to its current absolute deadline. Remove the floating `pointer-events-none` indicator and the redundant timer-page return link.

- [ ] **Step 4: Verify the browser flow**

Run the same Playwright flow and `node --import tsx --test tests/tournament-timer.test.ts`.
Expected: PASS; switching views preserves the countdown and creates no popup.

### Task 2: Edit the active timer inline

**Files:**
- Modify: `src/components/tournament-timer-provider.tsx`
- Modify: `src/components/countdown-timer.tsx`
- Modify: `src/app/timer/page.tsx`
- Modify: `windows/test-tournament.mjs`
- Test: `tests/tournament-timer.test.ts`

**Interfaces:**
- Add `updateTimerEndsAt(endsAt: number): void` to `TournamentTimerContextValue`; update the active timer and reset its one-shot alarm state.
- `CountdownTimer` validates whole-minute input with `isValidTimerDuration`, updates the provider, and replaces the `/timer` URL's `endsAt` query so refreshes and the Timer tab use the new deadline.

- [ ] **Step 1: Add failing editor assertions**

Extend the browser flow to activate the full-size countdown editor, set a valid duration, save, and assert the URL, displayed time, and Timer tab use the new deadline. Assert `0`, `1.5`, and `241` are rejected without changing the prior deadline; after expiry, editing must reset `alarmPlayed` so the new expiry can alarm once.

- [ ] **Step 2: Run the focused browser flow and confirm it fails**

Run the local mock-service Playwright flow.
Expected: FAIL because the full-size countdown has no editor.

- [ ] **Step 3: Implement the inline editor**

Make the countdown itself activate an inline minutes field. On valid save, calculate a new absolute deadline from the current time, call `updateTimerEndsAt`, replace the route query with that deadline, and keep the user on the Timer view. Clear the previous `alarmPlayed` state. Reuse `isValidTimerDuration`; do not add a modal or another timer state.

- [ ] **Step 4: Verify edit, expiry, and route persistence**

Run the browser flow and `node --import tsx --test tests/tournament-timer.test.ts`.
Expected: PASS; invalid input leaves the timer unchanged and a re-extended expired timer alarms once at its new deadline.

### Task 3: Verify Windows 10 timer navigation

**Files:**
- Verify: a local Windows 10 browser or app installation supplied for this test
- Verify: `src/components/tournament-timer-tabs.tsx`

- [ ] **Step 1: Run the timer flow on Windows 10**

After the Windows VM is ready, run the packaged app and drive its loopback server from Playwright Edge using the local `MANTIS_TEST_BROWSER` path. Run the timer start, switch, edit, and return flow; confirm the full-size timer continues while the tournament view is selected.

- [ ] **Step 2: Record the Windows 10 result**

Record only the OS/build and PASS/FAIL for timer switching and editing. This task depends on the local Windows VM prepared in the rating-publication plan. Do not send this worktree or any credentials to remote CI.
