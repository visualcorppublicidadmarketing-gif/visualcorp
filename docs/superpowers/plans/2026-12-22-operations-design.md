# Operations home design Implementation Plan

> **For agentic workers:** Use superpowers-executing-plans for inline execution.

**Goal:** Give the Operations home a distinctive, readable Visual Corp work surface.

**Architecture:** The /operaciones route redirects to /panel, rendered by UnifiedHome. Keep its existing data, permissions and navigation. Add scoped styles and replace decorative header and shortcut presentation.

**Tech Stack:** React, TypeScript, CSS, Lucide, Vite, Playwright.

**Spec:** User request to improve the Operations design using the installed Unslop skills.

## Global Constraints

- Preserve permissions, routes, profile selection and real data.
- Support light and dark themes, keyboard focus, reduced motion and narrow layouts.
- Use existing Visual Corp colors and components; no new runtime dependencies.

## Review Focus

- Missing data remains distinguishable from zero.
- Profile switching retains authorized tools.
- Narrow screens have no page overflow.
- Search and primary navigation remain usable by keyboard.
- Theme changes keep text readable.

### Task 1: Home presentation

**Files:** src/pages/admin/DashboardPages.tsx, src/pages/admin/operations-desk.css

**Interfaces:** Preserve UnifiedHome and its existing hooks and callbacks.

- [x] Add a browser regression check for the new header and existing controls. The initial run failed on the missing header.
- [x] Implement the scoped header, metric and shortcut presentation.
- [x] Run the browser check at mobile and desktop sizes in both themes with simulated data.
- [x] Run typecheck and build, review the diff and document limitations.

## Review and limitations

An independent review found that the weather description needed to remain visible, the metric layout needed to query its parent container, and historical chart bars needed more contrast. These were corrected. Decorative pointer spotlight handlers were intentionally removed from the home metrics and shortcuts. The wiring check retained all nine recorded links and both files.

Chrome tests cover 375, 768, 1280 and 1920 pixels in both themes, simulated profile switching, search opening and closing, chart rendering and page overflow. Production deployment and authenticated production data were not tested.
