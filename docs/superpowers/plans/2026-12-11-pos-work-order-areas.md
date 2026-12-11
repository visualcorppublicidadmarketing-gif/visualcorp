# POS Work Order Areas Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: Use superpowers-executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Make production-area selection compact and clear while preserving existing work-order behavior.

**Architecture:** Keep area state and template actions in CheckoutWorkspace.tsx; replace only the selection presentation with native details/summary. Keep selected-area-dependent fields outside the collapsible list and style the selector in the existing fulfillment stylesheet.

**Tech Stack:** React, TypeScript, existing POS CSS, Node.js source-contract tests.

**Spec:** docs/superpowers/specs/2026-12-11-pos-work-order-areas.md

## Global Constraints

- Preserve all existing area codes, templates, selected-area state, and installation synchronization.
- Keep structure and installation fields visible while their areas are selected.
- Do not add dependencies or change checkout data, RPCs, routes, or permissions.
- Prevent horizontal overflow at 950 px usable width and 390 px viewport width.

## Review Focus

- No selected areas: summary announces the empty state and the selector starts closed.
- One or many selected areas: summary count and labels match current state after individual toggles.
- Applying any existing template refreshes the summary and keeps its current area set.
- Installation selection continues to synchronize installationRequired.
- Closing the selector does not hide or clear conditional work-order fields.

---

### Task 1: Add a source-contract regression test

**Files:**
- Create: scripts/test-pos-work-order-areas.mjs

**Interfaces:**
- Existing component state remains authoritative; no new persisted shape.
- selectedWorkAreas remains the source for summary and checkboxes.

**Steps:**

- [ ] Add assertions for native closed details/summary, selected-area summary, six native checkbox labels, existing template handlers, conditional detail fields outside the list, and installation synchronization.
- [x] Run node --test scripts/test-pos-work-order-areas.mjs.
  **Expected:** it fails because the existing selector has no collapsible summary.

**Commit:** included with Task 2.

### Task 2: Implement the compact accessible selector

**Files:**
- Modify: src/pages/pos/CheckoutWorkspace.tsx
- Modify: src/pages/pos/pos-fulfillment.css
- Modify: scripts/test-pos-work-order-areas.mjs

**Steps:**

- [x] Render the selected count/names in the summary and the current area checkboxes inside native details.
- [x] Keep quick templates and conditional structure/installation fields in their existing behavioral positions.
- [x] Add wrapping two-column/one-column styles, visible focus, selected-state contrast, and safe min-width rules.
- [x] Run node --test scripts/test-pos-work-order-areas.mjs.
  **Expected:** all selector contract tests pass.
- [x] Validate CSS at 950 px and 390 px with scripts/test-pos-work-order-areas-layout.mjs using the real stylesheet.
  **Expected:** document scroll width does not exceed viewport width; summary and labels remain readable.
- [x] Run git diff --check.
  **Expected:** no whitespace errors.

**Commit:** feat(pos): compact production area selector

---

## Final Verification

- Run node --test scripts/test-pos-work-order-areas.mjs.
- Run npm run build:checked.
- Run npm run test:pos-recovery.
