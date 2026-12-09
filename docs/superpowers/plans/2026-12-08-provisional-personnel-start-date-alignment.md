# Provisional Personnel Start Date Alignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Align every active Visual Corp personnel record and its open employment period to provisional system start date 2026-12-01, preserving the prior dates in an auditable event.

**Architecture:** One idempotent Supabase migration targets the two verified mismatches, checks all preconditions, temporarily disables only the period guard, sync, period-event, and generic record-log triggers, then updates both tables and inserts one explicit audit event per changed record. Access guards and actor attribution stay enabled; a final assertion protects active status and date alignment.

**Tech Stack:** Supabase PostgreSQL, Supabase CLI migration, Git.

**Spec:** docs/superpowers/specs/2026-12-08-provisional-personnel-start-date-alignment.md

## Global Constraints

- Treat 2026-12-01 only as the provisional start of system use; it is not a verified employment start date.
- Do not calculate or change payments, debts, compensation, or salaries.
- Do not change status, compensation, account links, or closed employment periods.
- Preserve Visual Corp access guards and actor attribution.
- Abort if live data differs from the verified preconditions.

## Review Focus

- Renamed, moved, inactive, or duplicate target rows must abort.
- Changed prior dates or missing open periods must abort without partial changes.
- Period triggers could falsely close a period or deactivate a worker; suspend only the identified triggers and restore them.
- An ambiguous actor or missing personnel edit permission must abort.
- A retry must not duplicate correction events.

---

### Task 1: Align and audit the provisional personnel start dates

**Files:**
- Create: supabase/migrations/20261208184623_personnel_provisional_start_date_alignment.sql
- Create: docs/superpowers/specs/2026-12-08-provisional-personnel-start-date-alignment.md
- Create: docs/superpowers/plans/2026-12-08-provisional-personnel-start-date-alignment.md

**Interfaces:**
- Consumes: active Visual Corp personnel, one open period per active record, and Esteban's existing account.
- Produces: matching start_date = 2026-12-01 in personnel_records and every open period, plus one reasoned record_updated event per corrected record.

- [x] **Step 1: Review preconditions.** Confirm 12 active records, two mismatches (Esteban Nicola and Jonathan), one open period per active record, and a unique audit actor with personnel.edit.
- [x] **Step 2: Apply the migration.** Keep it transactional and idempotent. Change only the two verified mismatches and preserve the prior dates and provisional-use limitation in audit summaries.
- [x] **Step 3: Verify production.** Confirm all 12 active records and periods use 2026-12-01, status remains active, each correction has one detailed audit event, there are no false closures, and compensation values are unchanged.
- [x] **Step 4: Publish source.** Commit the migration, spec and completed plan on the isolated branch, open a focused PR, merge under the user's explicit publish instruction, and verify the merged commit.

## Completion evidence

Applied migration: 20261208184623_personnel_provisional_start_date_alignment. Corrected Esteban Nicola (event 33) and Jonathan (event 34). Verified 12 active records and open periods aligned to 2026-12-01; 0 active-date mismatches; 0 closure events; all four correction-scoped triggers enabled. Merged PR: https://github.com/visualcorppublicidadmarketing-gif/visualcorp/pull/487. Merge commit: ecb8e245ac15b83bb6d00ea7248f1ad069794869.
