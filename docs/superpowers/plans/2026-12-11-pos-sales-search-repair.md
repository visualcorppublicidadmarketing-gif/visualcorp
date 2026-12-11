# POS Sales Search Repair Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: Use superpowers-executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Repair the confirmed-sales panel and the POS handoff from the global web-request inbox.

**Architecture:** Add one corrective migration that replaces the existing sales-search function under the exact same signature, and remove the invalid organization filter from request lookup while leaving RLS in place. PGlite and source-contract tests cover each database contract.

**Tech Stack:** PostgreSQL migration, PGlite, Node.js test runner, React/TypeScript.

**Specs:** docs/superpowers/specs/2026-12-11-pos-sales-search-repair.md; docs/superpowers/specs/2026-12-11-pos-request-handoff-repair.md

## Global Constraints

- Keep all nine search RPC arguments, defaults, types, and return type unchanged.
- Do not edit a previously applied migration or change the migration ledger manually.
- Do not include personal customer data in tests or reports.
- Do not add synthetic public requests or submit a real sale for QA.
- Preserve public_requests RLS, which requires crm.view for authenticated reads.
- Keep the full handoff out of the way of durable recovery and prevent partial data from replacing the current checkout.

## Review Focus

- Customer rows with a name must match full_name.
- Sales with and without payment rows must return correct collected amounts and method summaries.
- Search returns later pages and the POS appends them without losing earlier rows.
- Search remains scoped to the authorized branch and organization; recovery IDs retain current behavior.
- Request lookup filters by the global inbox id only and relies on the existing RLS policy.
- No UI error is silently treated as a successful request handoff; request dimensions in m and cm calculate identically.
- Public-request import waits for durable recovery and applies all client/order data atomically.

---

### Task 1: Regression test and corrective sales-search migration

**Files:**
- Create: scripts/test-pos-sales-search.mjs
- Create: supabase/migrations/20261211150000_pos_sales_search_customer_column_fix.sql

**Interfaces:**
- Preserve public.search_visualcorp_pos_sales(uuid,uuid,text,text,timestamptz,timestamptz,integer,integer,uuid[]) returns jsonb.
- Project app_private.visualcorp_sale_balance.collected in the matching CTE and expose it as JSON paid.
- Keep row numbering correct across OFFSET pages and use the stored payment_method for sales with no payment rows.

**Steps:**

- [x] Write the PGlite fixture and tests for name filtering, payment output, branch guard, empty query, recovery IDs, and exact signature.
- [x] Run node --experimental-strip-types --test scripts/test-pos-sales-search.mjs; it failed because the corrective migration was missing.
- [x] Add the new migration, changing c.name to c.full_name and projecting b.collected through the CTE.
- [x] Run the same test command; all assertions pass.
- [x] Run git diff --check; no whitespace errors.
- [x] Extend the PGlite regression to cover next/last pages, unpaid method fallback, settled refunds, defaults, and branch authorization; all pass.
- [x] Fix the POS load-more behavior to append and deduplicate rows.

**Commit:** fix(pos): repair confirmed sales search query

### Task 2: Repair the global public-request lookup

**Files:**
- Create: scripts/test-pos-request-handoff.mjs
- Create: docs/superpowers/specs/2026-12-11-pos-request-handoff-repair.md
- Modify: src/pages/pos/CheckoutWorkspace.tsx

**Interfaces:**
- public_requests has no organization_id; RLS grants authenticated reading only with crm.view.
- The POS handoff remains keyed by fromRequest id; no database signature or policy changes.
- Meter dimensions from the public configurator are converted to centimeters before POS pricing.
- Failed or incomplete import leaves current checkout state untouched and offers retry.

**Steps:**

- [x] Write the source/schema contract test for the global inbox, current RLS policy, durable recovery guard, retries, and atomic replacement.
- [x] Run node --experimental-strip-types --test scripts/test-pos-request-handoff.mjs; the initial test failed on the existing organization_id filter and the import helper was missing.
- [x] Remove the invalid filter and prepare validated handoff lines separately, including cm/m conversion.
- [x] Run node --experimental-strip-types --test scripts/test-pos-request-handoff.mjs; the contract and metric conversions pass.
- [x] Run git diff --check; no whitespace errors.
- [x] Fix the area-count singular and synchronize both installation controls.

**Commit:** fix(pos): load public requests from global inbox

### Task 3: Publish and verify the production repairs

**Files:**
- No new source files.

**Steps:**

- [x] Run the full POS/admin-route/cash-recovery/layout/build validation list at the end of this plan; every command passed, including 21 unified POS regressions, 7 recovery checks, 6 cash-integrity checks, 4 area/layout checks, and build:checked.
- [ ] Push branch fix/pos-unificado-qa-20261211 and create a pull request against main.
- [ ] Wait for Verify Visual Corp Suite and Vercel status to be success; squash merge the PR.
- [ ] Apply the reviewed sales-search migration through the Supabase migration workflow without changing its RPC signature.
- [ ] Recheck the authenticated confirmed-sales panel and verify the 42703 error is gone.

**Expected:** CI and Vercel succeed, the migration repairs sales history, and request lookup no longer references a nonexistent column.

---

## Final Verification

- [x] Run node --experimental-strip-types --test scripts/test-pos-sales-search.mjs (2/2 pass).
- [x] Run node --experimental-strip-types --test scripts/test-pos-request-handoff.mjs (2/2 pass).
- [x] Run node --experimental-strip-types --test scripts/test-unified-pos-quote.mjs scripts/test-commercial-handoff.mjs scripts/test-pos-quick-sale.mjs scripts/test-pos-universal-search.mjs (21/21 pass).
- [x] Run node --test scripts/test-pos-work-order-areas.mjs scripts/test-pos-work-order-areas-layout.mjs (4/4 pass at 950px and 390px).
- [x] Run npm run test:admin-route-integrity (7/7 pass).
- [x] Run npm run validate:admin-routes (99 routes coherent).
- [x] Run npm run test:pos-recovery (7/7 pass).
- [x] Run npm run test:cash-session-integrity (6/6 pass).
- [x] Run npm run build:checked (exit 0).
- [x] Run git diff --check (clean).
- Confirm the migration changes no RPC signature and is applied only after merge through the migration workflow.
