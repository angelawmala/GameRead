# GameRead — Web App (Parent Dashboard + Child Prototype)

GameRead is an "earn screen-time by reading" parental-control platform: children read
parent-uploaded books to earn play-time, and parents manage children, books, app rules,
schedules and reward ratios. This repository is the **React web app**, now wired to a
live **Supabase** backend. (The production child reader is a separate desktop app; the
web `/child` screens remain as a prototype.)

---

## Quick start

```bash
npm install
cp .env.example .env.local      # fill in your Supabase URL + publishable key
npm run dev                     # http://localhost:5173  (HashRouter)
npm run build                   # tsc type-check + production build
npm run lint
npm test                        # reward-formula unit tests
```

The app talks to Supabase on every request, so **`.env.local` is required**:

```ini
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...   # publishable key — safe in the client; RLS protects data
```

Regenerate DB types after any schema change:

```bash
npx supabase gen types typescript --project-id <project-ref> > src/types/supabase.ts
```

---

## Tech stack

Vite · React 18 · TypeScript (strict) · Tailwind (tokens in `tailwind.config.js`) ·
React Router (HashRouter, one flat table in `src/routes.tsx`) · TanStack Query · Recharts ·
react-hook-form + zod · **@supabase/supabase-js** · **pdfjs-dist / mammoth / jszip** (client-side
document parsing).

---

## Architecture

- **Swappable data layer.** The UI only ever calls the `GameReadApi` interface
  (`src/services/api.ts`). `src/services/index.ts` wires it to `supabaseApi.ts`
  (`src/services/supabaseClient.ts` holds the typed client). Screens never import services
  directly — they use the hooks in `src/hooks` (`queries.ts` reads, `mutations.ts` writes).
- **Server-authoritative rewards (NFR-05).** The reward formula
  `min(floor(verifiedMinutes × ratio), dailyCapRemaining)` lives in `src/lib/reward.ts` for
  **optimistic display only**; the source of truth is the `end_session` Postgres RPC, which
  writes the earned ledger row. Wallet/session/play-time writes all go through
  `SECURITY DEFINER` RPCs so a tampered client cannot credit itself.
- **Realtime.** `subscribe()` listens to Postgres changes so parent + device stay in sync.

---

## Supabase backend

- **Tables** (`public`): `profiles`, `children`, `books`, `current_reads`, `book_progress`,
  `assignments`, `reading_sessions`, `rules`, `reward_settings`, `schedule_blocks`, `alerts`,
  `playtime_ledger`, `live_state`, `preferences`.
- **RLS.** Every table is row-level-secured and family-scoped: a parent sees their own data,
  a paired child sees its own. Parent-control tables (`reward_settings`, `rules`,
  `schedule_blocks`, `assignments`, `books`) are **read-only to the child** — only the owning
  parent can write. Anonymous accounts cannot create children.
- **RPCs.** `end_session` (reward engine), `get_wallet`, `get_stats`, `start/pause/resume/
  record_progress/end` session, `spend_playtime` / `start_play` / `end_play`, `pair_device`
  (family-code pairing), `email_for_identifier` (username→email login), plus RLS helpers.
- **Storage.** Private `book-files` bucket holds each uploaded book's original file and its
  normalized text, under a per-parent `{parent_id}/{book_id}/…` prefix enforced by policies.

### Auth
Email/password (sign in with **username or email**), **Google OAuth**, and **anonymous
sign-in** for child device pairing via a 6-digit `family_code`. Dashboard prerequisites:
enable **Anonymous sign-ins** and the **Google** provider, and (for instant signup→home)
turn **Confirm email** off. The returning OAuth session is handled by
`src/hooks/useAuthSync.ts`.

### Book uploads
Parents upload a document (**PDF, DOCX, EPUB, TXT, Markdown, HTML**) in the Library. It is
parsed **client-side** (`src/lib/ingest.ts`) into normalized reading text + a page count,
then the original and text are stored in Supabase Storage — so readers consume plain text and
never parse raw files. Guardrails: type allowlist, 25 MB cap, and an ownership-consent check.

---

## Route map

| Route | Screen |
|---|---|
| `/` | Sign up / Log in (email/username, Google, or child family-code) |
| `/parent` | Dashboard (live metrics + monthly chart) |
| `/parent/family` | My Family (add child → real pairing code) |
| `/parent/tasks` | Assigned Tasks (assign from your library) |
| `/parent/library` | Library (upload / preview / remove books) |
| `/parent/rules` | Rules (Apps / interactive Schedule grid / Rewards) |
| `/parent/playtime` | Playtime & History (Wallet / Ledger / Alerts) |
| `/parent/settings` | Settings |
| `/child/*` | Child web prototype (superseded by the desktop reader) |
| `/dev/components` | Component gallery |

---

## Project structure

```
src/
  components/ui/   shared design system (Card, Button, BookCover, Modal, Select, DataState, …)
  layouts/         ChildLayout · ParentLayout (cream web + blue sidebar)
  features/        screens grouped by role (auth, child, parent, dev)
  hooks/           queries.ts (reads) · mutations.ts (writes) · useActiveChild · useAuthSync · useCrossTabSync
  services/        api.ts (interface) · supabaseApi.ts · supabaseClient.ts · index.ts
  lib/             reward.ts (display formula) · ingest.ts (document parsing) · paginate.ts · format.ts
  types/           db.ts (app types) · supabase.ts (generated DB types)
```

---

## Conventions

1. Screens use the hooks in `src/hooks` — never import `services/*` directly.
2. Every list/form handles loading, empty and error via `<DataState>`.
3. Use the design tokens (pink / blue / cream / navy / accent) and shared components.
4. Reward maths stays in `src/lib/reward.ts`; the server RPC is authoritative.
5. Regenerate `src/types/supabase.ts` after every schema change.

---

## Status & remaining work

- **Parent side** runs on live Supabase data across all screens.
- The **device agent / desktop reader** (process scanning, blocking, tamper detection) is a
  separate application; `alerts` and `live_state` populate once it writes to them.
- The web `/child` screens are a prototype kept for reference.
