# Life Map

A minimalist, monochrome life calendar built with Vite, React, TypeScript, plain CSS variables, and a viewport-virtualized HTML Canvas.

## Features
- **3-step onboarding** with inline validation and smooth fade transitions (returning visitors skip straight to their map)
- **Three views**: **Days** (7 × 53 block per year, filled column by column), **Weeks** (52 per year, default), and **Months** (12 per year)
- **Exact calendar-date math** (no timezone shifts, origin-based month clamping for 31st birthdays, Feb 29 → Feb 28 in non-leap years, exclusive end date)
- **High-performance HTML Canvas** rendering only visible boxes, staying smooth even with 40,000+ days
- **Zoom & navigation**: 50%–300% via buttons, `Ctrl/Cmd + scroll`, two-finger pinch, `Fit to width`, and `Jump to today`
- **Life stage brackets** in the right margin (`Early Years 0–5`, `School 6–17`, `College 18–21`, `Career 22–59`, `Retirement 60+`)
- **Milestones, goals & memories**: Click or tap any day, week, or month box to save a note (marked directly on the grid and browsable in the Notes drawer)
- **PDF export**: Download your complete Life Map poster compacted onto an exact A4 sheet (plus A4 notes & goals appendix pages when notes exist) — zero extra dependencies
- **Backup & transfer (Import / Export JSON)**: Move your profile, all notes across Days/Weeks/Months, and active view between devices from **Edit** or directly from Onboarding
- **Accessible & private**: Keyboard-navigable controls, screen-reader stats summary, `prefers-reduced-motion` support, and `localStorage`-only persistence

## Getting Started

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

## Other Commands

```bash
npm test         # Run unit tests for calendar-date logic (Vitest)
npm run build    # Type-check and build for production
npm run preview  # Preview the production build locally
```

## Acceptance Check (1 Jan 2000 → 1 Jan 2080)
- Months view: **960** boxes
- Weeks view: **4,160** boxes
- Days view: **29,220** boxes
