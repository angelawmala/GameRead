# GameRead

**Earn screen time by reading.** GameRead is a parental-control system where children unlock play time on their computer by reading assigned books — the more verified reading they do, the more playtime they earn, and until they meet their daily reading goal the device stays locked to non-allowed apps.

> No hosted demo: the parent side is a local web dashboard and the child side is a Windows desktop (Electron) app. See the screenshots below, or follow [Setup & usage](#setup--usage) to run it locally.

---

## Screenshots

| Parent dashboard | My Family |
|---|---|
| ![Parent dashboard showing weekly reading time, device status, security alerts, and a monthly pages-read chart](docs/images/parent-dashboard.png) | ![My Family page with a child profile card, pairing code, and play balance](docs/images/parent-my-family.png) |

| Assigned tasks | Library |
|---|---|
| ![Assigned Tasks page listing a book assigned to a child with due date, progress bar, and status](docs/images/parent-assigned-tasks.png) | ![Library page showing an uploaded book with a generated cover and a Preview action](docs/images/parent-library.png) |

| Rules — Apps & device discovery | Rules — Reward ratio |
|---|---|
| ![Rules screen with an app allow/block form and a "Detected on this device" picker listing running apps](docs/images/parent-rules-apps.png) | ![Reading-to-play reward settings: ratio slider, base reward, bonus cap, and daily cap](docs/images/parent-rules-rewards.png) |

| Playtime & History | Child reading window |
|---|---|
| ![Activity ledger listing reading-bonus entries with dates and minutes earned](docs/images/parent-playtime-history.png) | ![Child reading window: a two-page book reader with a countdown timer and a top toolbar](docs/images/child-reader.png) |

---

## Problem

Screen-time limits are blunt — they cap play but don't encourage anything in return. GameRead flips that: play time is **earned** by reading, the reading is **verified** (not just "book open"), and the rules are enforced on the actual device rather than relying on the child's cooperation.

## Key features

**Parent web dashboard**
- **Family management** — add children, each with a 6-digit pairing code, reading level, and live device status.
- **Library** — upload books (PDF, EPUB, DOCX, TXT, Markdown, HTML); text is extracted in-browser, and title/author auto-fill from the file's metadata.
- **Assignments** — assign books to one or more children with due dates and reading targets.
- **Rules & controls (per child):**
  - **App allow/block list**, plus a **"Detected on this device" picker** that lists the apps the child's device is actually running so you pick the exact process with one click (no guessing names).
  - **Weekly schedule** with **lockdown** hours.
  - **Reading-to-play reward** — ratio, base reward, bonus cap, and daily cap.
- **Playtime & history** — wallet balance, an activity ledger of earned minutes, and a **security-alerts** feed (tamper/shutdown events).

**Child desktop app**
- **Verified reading** — the authoritative clock only credits time while a book is open, focused, and actively read (anti-skim checks).
- **Reading-lock enforcement** — while the daily reading goal is unmet (or during a lockdown hour), non-allowed apps that own a window are closed after a 15-second grace warning; blocked apps are always closed; allowed apps and system processes are never touched. Works offline from a cached policy.
- **Running-app monitoring** — reports the child's own running apps (system/service processes excluded) so the parent can allow/block them precisely.
- **Reader** — two-page or scrollable layouts, display themes, text size/zoom, dyslexia-friendly option, and bookmarks.
- **Rewards & motivation** — avatars, nicknames, and reading badges.
- **Safe exit** — a frameless, non-minimizable window; leaving early requires a parent emergency PIN until the daily goal is met.

## Tech stack

| Layer | Technology |
|---|---|
| Parent web app | React + TypeScript (Vite), Tailwind CSS, React Router, TanStack Query, Recharts |
| Child desktop app | Electron, plain-DOM TypeScript (no framework/bundler), hand-written CSS |
| Backend | Supabase — PostgreSQL with Row-Level Security, `SECURITY DEFINER` RPC functions, Supabase Auth, Supabase Storage |
| Shared | One design-token source (`design-tokens/`) consumed by both apps |

## Setup & usage

**Prerequisites:** Node.js 18+, and a Supabase project (the apps read/write through the Supabase client; the reward, enforcement, and badge logic live in the database).

**1. Configure Supabase keys**
- Parent: `cd UserInterface && cp .env.example .env`, then fill in your Supabase URL and anon key.
- Child: set the Supabase URL and anon key in `ChildClient/src/config.ts`.

**2. Run the parent dashboard**
```bash
cd UserInterface
npm install
npm run dev        # http://localhost:5173
```

**3. Run the child desktop app** (Windows)
```bash
cd ChildClient
npm install
npm run dev        # builds and launches the Electron app
```
Pair the child app with the 6-digit code from the parent's **My Family** page, then assign a book and start reading.

## Tests

- **Parent:** 10 unit tests (Vitest) covering the reward formula and reader pagination — all passing (`cd UserInterface && npm test`).
- **Child:** no automated tests yet (see Roadmap).

## Architecture decisions & trade-offs

- **All privileged work lives in the Electron main process.** The child UI is a sandboxed renderer that reaches the system only through a narrow, context-isolated IPC bridge — it never touches Node, tokens, or process control directly. This keeps the authoritative clock and app-enforcement tamper-resistant from the UI.
- **Business logic runs in the database, not the client.** The reward formula, policy, badge evaluation, and offline-session upload are `SECURITY DEFINER` RPCs behind Row-Level Security, so a child device can read its rules but cannot change them or forge rewards.
- **Enforcement closes apps on a scan rather than blocking launches.** A ~2-second `tasklist`/`taskkill` loop is simple and dependency-free; the trade-off is a brief window before a reopened app is closed again (true launch-blocking would need lower-level OS hooks).
- **Privacy by design.** Only the signed-in user's own running-app names are reported; system/service processes are excluded, and there is no screen, keystroke, or communication capture.
- **The child app is intentionally framework-free** (plain-DOM TypeScript) to stay lightweight, while the parent app uses React for a richer management UI; both share one color-token source to stay visually consistent.

## Known limitations & roadmap

- **Child app is Windows-only** (relies on Windows process tooling).
- **Enforcement is close-on-scan**, not launch-prevention.
- **Offline-only reading sessions** don't yet persist the resume position.
- **Dyslexia font** is a sans-serif approximation (bundling a dedicated font is planned).
- **Roadmap:** parent-side badge display, security hardening and bypass testing, broader automated test coverage, and a packaged installer.

## Contributing, support & license

- **Support / issues:** please open a GitHub issue.
- **Contributing:** not open to external contributions yet while licensing and future direction are being decided — open an issue first if you'd like to collaborate.
- **License:** © 2026 Angel Mala. All rights reserved. No open-source license is granted yet — licensing is under consideration while collaboration and future direction are decided. Please open an issue or contact me about use or contributing.
