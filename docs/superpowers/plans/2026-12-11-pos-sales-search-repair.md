# POS Sales Search Repair Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: Use superpowers-executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Restore the confirmed-sales panel by correcting its database function without changing its RPC contract.

**Architecture:** Add one corrective migration that replaces the existing function under the exact same signature. Add a PGlite regression test that executes the migration against a minimal fixture and verifies customer-name search and collected-payment output. After tests pass, publish through a pull request, wait for CI and Vercel, then apply the reviewed migration through the Supabase migration workflow and re-check the panel.

**Tech Stack:** PostgreSQL migration, PGlite, Node.js test runner, GitHub Actions, Vercel, Supabase migration tool.

**Spec:** docs/superpowers/specs/2026-12-11-pos-sales-search-repair.md

## Global Constraints

- Keep all nine RPC arguments, defaults, types, and return type unchanged.
- The migration must be reviewed in the PR and applied through the migration workflow after merge.
- Do not edit any previously applied migration or change the migration ledger manually.
- Do not include personal customer data in tests or reports.
- Do not submit a real sale as a QA step.

## Review Focus

- Customer rows with a name must match full_name, including a query with no sale-code match.
- Sales with and without payment rows must return the expected collected amount.
- The authorized branch and organization scope must remain enforced.
- Empty query and recovery IDs must retain current behavior.
- paid remains the returned JSON property name and represents collected payments; no value is lost when it is zero.

---

### Task 1: Regression test and corrective migration

**Files:**
- Create: scripts/test-pos-sales-search.mjs
- Create: supabase/migrations/20261211150000_pos_sales_search_customer_column_fix.sql

**Interfaces:**
- Preserve public.search_visualcorp_pos_sales(uuid,uuid,text,text,timestamptz,timestamptz,integer,integer,uuid[]) returns jsonb.
- Project app_private.visualcorp_sale_balance.collected in the matching CTE and expose it as JSON paid.

**Steps:**

- [x] Write the PGlite fixture and tests for name filtering, payment output, branch guard, empty query, recovery IDs, and exact signature.
- [x] Run node --experimental-strip-types --test scripts/test-pos-sales-search.mjs.
  **Expected:** it fails because the corrective migration file does not exist yet.
- [x] Add the new migration with the existing function body, changing only c.name to c.full_name and projecting b.collected through the CTE.
- [x] Run the same test command.
  **Expected:** all regression tests pass and the identity arguments equal the original nine-argument signature.
- [x] Run git diff --check.
  **Expected:** no whitespace errors.

**Commit:** fix(pos): repair confirmed sales search query

### Task 2: Publish and verify the production repair

**Files:**
- No new source files.

**Steps:**

- [ ] Run the full POS/admin-route/cash-recovery validation list at the end of this plan.
- [ ] Push branch fix/pos-unificado-qa-20261211 and create a pull request against main.
- [ ] Wait for Verify Visual Corp Suite and Vercel status to be success; squash merge the PR.
- [ ] Apply the reviewed migration through the Supabase migration workflow without changing its RPC signature.
- [ ] Recheck the authenticated POS confirmed-sales panel and confirm that the 42703 error is gone.

**Expected:** branch checks and Vercel are successful, and the deployed RPC query returns the panel data.

---

## Final Verification

- Run node --experimental-strip-types --test scripts/test-pos-sales-search.mjs.
- Run node --experimental-strip-types --test scripts/test-unified-pos-quote.mjs scripts/test-commercial-handoff.mjs scripts/test-pos-quick-sale.mjs scripts/test-pos-universal-search.mjs.
- Run npm run test:admin-route-integrity.
- Run npm run validate:admin-routes.
- Run npm run test:pos-recovery.
- Run npm run test:cash-session-integrity.
- Run npm run build:checked.
- Confirm the migration changes no RPC signature and is applied only after merge through the migration workflow.
