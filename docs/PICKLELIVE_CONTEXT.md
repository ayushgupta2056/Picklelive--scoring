<p align="center">
  <img src="https://raw.githubusercontent.com/ayushgupta2056/Picklelive--scoring/ccr-a9246ca8-0jdx7m/docs/brand/picklelive-logo.png" alt="PickleLive logo" width="120" />
</p>

<h1 align="center">PickleLive — product & technical context</h1>
<p align="center"><b>Live team-vs-team pickleball tournament scoring, point by point.</b><br/>
Live: <a href="https://picklelive-qjlt.onrender.com">picklelive-qjlt.onrender.com</a> · Repo: <code>ayushgupta2056/Picklelive--scoring</code> (branch <code>ccr-a9246ca8-0jdx7m</code>)</p>

> Logo files: `docs/brand/picklelive-logo.png` (512×512) and `docs/brand/picklelive-logo.svg`: a lime ball (#C6FF00) with five dark dots on near-black.
> Brand: OLED-dark "sports broadcast" look, a single electric-lime accent (#C6FF00), live red (#FF3B5C), Barlow Condensed for scores and headings, Inter for body text.

---

## 1. What it is (one paragraph)

PickleLive runs **team pickleball events** where every fixture is a **tie**: Team A vs Team B, made of several **category matches** (U18 Mixed, Men's Doubles, Women's Doubles, Mixed Doubles, Open Singles…). The team with more match points wins the tie. Organisers set everything up in an **admin console**, **referees score from any phone**, and **fans, TVs and laptops follow live** with no refresh. Nothing about categories is hard-coded. It works for any event format built from teams and categories.

## 2. Who uses it

| Role | How they get in | What they do |
|---|---|---|
| **Admin / organiser** | `/admin`, email + password (env vars), httpOnly JWT cookie | Tournaments, categories, tie formats, teams, players (CSV import), stages, schedule, big-screen control, settings, exports, audit log |
| **Referee** | `/ref`, **one shared referee login** for all referees (set in Admin → Settings). Many can be signed in at once. Per-match secret links `/ref/:matchId?token=…` also still work. | Pick teams → court → category → players → who serves → START, then score rally by rally |
| **Public / fans** | No login: `/t/:slug` | Live home, schedule, standings, brackets, teams, players, category leaders, tie and match pages |
| **Venue TV** | `/t/:slug/tv` (no login) | Big-screen broadcast view. What it shows is chosen from the admin, or on the TV itself via a hover dock |

## 3. How a match day works (end to end)

1. **The admin sets up the tournament:**
   - name, venue, dates, timezone (default Asia/Kolkata) and **age cutoff date**;
   - **categories:** format singles/doubles, gender rule Any/Men/Women/Mixed 1M+1F, age rule Under X / X+ / range, optional DUPR range, default scoring;
   - a **tie format:** an ordered list of category slots, with optional weights and a decider slot. It also sets what happens on a level tie (decider or draw), early stop, the max categories per player per tie, and whether pairs may repeat;
   - **teams** and **players** (CSV import with a row-by-row error report; photos are auto-resized);
   - **stages:** round-robin groups (circle method) → seeded knockout (byes, 3rd place, fill from standings), or either one alone;
   - **auto-schedule** onto courts, then fine-tune on a drag-and-drop **schedule board** that warns about conflicts.
2. **A referee signs in** on a phone at `/ref` and goes step by step, with nothing prefilled:
   1. Which **two teams** are playing.
   2. Which **court.**
   3. Which **category** match (for example U18 Mixed).
   4. **Players**, using a type-to-search box per player. Ineligible players are greyed out with the reason, e.g. "Over 17 on cutoff date" or "Mixed needs 1M + 1F".
   5. **Who serves first**, and **where they stand** (a mini court with swap buttons). The format defaults to **1 game to 11 with side-out scoring** and can be changed to best of 3/5 or 15/21 points.
   6. **START MATCH.** That one tap saves and locks the lineups and begins scoring.
3. **Scoring:** two giant team-colour buttons ("DNK WON RALLY" / "KIT WON RALLY") and a big **UNDO**. The engine works out points, side outs, server #1/#2, court positions, switch-ends and game/match point, and shows the score call ("4-2-1"). The referee only confirms game- and match-ending rallies. Other actions: timeouts with countdown, medical timeout, warnings, retire/forfeit. It works **offline**: taps queue on the phone and sync in order when the connection returns.
4. **Everyone else sees it live** over WebSockets:
   - the public site (live ties, live match cards, standings and brackets update instantly);
   - the match page (scoreboard, court diagram, momentum chart, stats, point timeline);
   - the **TV**.
5. **The tie engine** totals the tie with slot weights, stops early when the tie is decided (remaining matches "not required" or dead rubbers), and plays a decider or records a draw. Knockout winners advance automatically, and standings update with configurable tiebreaks (tie points → head-to-head → match diff → game diff → point diff → points scored).

### Key rules the system enforces
- **One team, one tie at a time.** Once A vs B starts, neither team can start another tie until every category of A vs B is finished. The server enforces it, and the screens warn about it.
- **Eligibility:** age on the cutoff date, gender rule, skill range, max categories per player per tie, and no repeated pairs. The admin can override with a reason.
- **The server is the source of truth.** Every rally is an event, and match state is rebuilt by replaying the events. That gives perfect undo and crash recovery. Events are deduplicated by idempotency key, and out-of-order ones are rejected.

## 4. Screens at a glance

- **Public** (`/t/:slug`):
  - Live (hero live ties with category chips, "On court" cards, Up next, Recent results);
  - Schedule (by day, court, category, team, stage; shown in the tournament timezone);
  - Standings, Brackets, Teams, Players, Leaders (per-category best teams and pairs);
  - Tie page, Match page;
  - a share button and QR code everywhere; installable as a PWA.
- **TV** (`/t/:slug/tv`): views are *All live ties*, *One team* (with a team panel: record, group rank, all its ties, roster), *One tie*, and *Rotate*. Hovering at the bottom (or pressing M) opens a dock to pick the view, team or tie. There's a results ticker, and the layout scales from 720p to 4K.
- **Referee** (`/ref`): sign in, a simple chooser, a one-screen setup, then the scoring screen and the final submit.
- **Admin** (`/admin`):
  - Dashboard and Categories;
  - Tie formats, Teams, Players, Stages;
  - Schedule board and Big display control;
  - Settings (points system, tiebreaks, rest gap, referee login, CSV exports) and Audit log.

## 5. Tech stack & architecture

- **One service:** Node 20 + Express + Socket.IO (TypeScript). It also serves the built React app.
- **Database:** PostgreSQL via Prisma. Images are stored in Postgres, because Render's disk is ephemeral.
- **Frontend:** React + Vite + TypeScript, Tailwind + shadcn-style UI, Framer Motion, TanStack Query.
- **Pure, unit-tested engines** shared by server and client:
  - `shared/scoring`: event-sourced rally engine (USA Pickleball side-out and 2026 rally scoring);
  - `shared/tie`: tie scoring and the one-tie-at-a-time rule;
  - `shared/eligibility`;
  - `shared/tournament`: round-robin and brackets, standings, schedule conflicts, schedule planner.
- **Realtime:** Socket.IO rooms per tournament, tie and match. Public sockets are read-only.
- **Security:**
  - helmet with a strict CSP; requests from other sites are rejected;
  - rate limits on sign-in, referee and admin endpoints;
  - bcrypt and JWT cookies; referee tokens stored hashed;
  - zod validation on every input;
  - private fields (DOB, phone, manager contact) never reach public APIs.
- **Tests:** 92 Vitest unit tests and 3 Playwright end-to-end tests (full match day, multi-referee login, TV dock).
- **Hosting:** Render, Singapore region. `render.yaml` sets up the web service and Postgres. Build: `npm ci --include=dev && npx prisma migrate deploy && npm run build`; start: `npm start`; health check `/healthz`.

### Data model (Prisma, simplified)
- **Tournament:** slug, timezone, ageCutoffDate, courtNames[], settings JSON (points, tiebreaks, rest gap, display mode).
- **Category** and **TieTemplate → TieTemplateSlot** (order, category, weight, isDecider).
- **Team**, and **Player** (dob, gender, skill, team).
- **Stage → Group → GroupTeam**.
- **Tie:** stage/group, teamA/teamB, status, score, winner, nextTie links for knockouts.
- **Match:** tie, category, slotOrder, config JSON, status, court, scheduledAt, refTokenHash, seq, cachedState.
- **MatchLineup:** match, team, playerIds, locked, override reason.
- **ScoreEvent:** match, seq, type, payload, idempotencyKey, actor. This is the source of truth.
- **AuditLog** and **AppSetting** (the shared referee login, stored hashed).

### Useful API surface (for integrating with another website)
- **Public read API, no auth:**
  - `GET /api/public/tournaments`: published tournaments.
  - `GET /api/public/t/:slug`: one bundle with tournament, categories, teams, players (public fields only), stages, ties with matches and live state, standings and category leaders.
  - `GET /api/public/matches/:id`: full live state of one match.
- **Realtime:** a Socket.IO client emits `join` with `["t:<tournamentId>"]` and receives `match:update`, `tie:update` and `tournament:invalidate`.
- **Admin API** (`/api/admin/*`, admin cookie):
  - create a tournament: `POST /api/admin/tournaments`;
  - teams: `POST /api/admin/tournaments/:tid/teams`;
  - **bulk players from CSV:** `POST /api/admin/tournaments/:tid/players/import` (`name, gender, dob, team_code, skill, jersey, handedness, phone, notes`);
  - stages, generation, scheduling;
  - exports: `GET …/export/standings.csv` and `…/export/results.csv`.
- **Embeddable pages** (link or iframe from the same origin): `/t/:slug`, `/t/:slug/tv`, `/t/:slug/tie/:id`, `/t/:slug/match/:id`.

## 6. What it does NOT do (gaps a new website would fill)
- No **public registration**: teams and players are entered by the admin or imported from CSV.
- No **payments**: there are no entry fees, checkout, invoices or refunds.
- No **player or team accounts**: the only logins are admin and the shared referee login.
- No **multi-organiser / multi-tenant** model: one admin per deployment, although it can host many tournaments.
- No **auction or draft** step. Team rosters are assumed to be decided already, e.g. by a separate auction app, then imported here via CSV or the admin API.

## 7. How it could plug into a one-stop tournament website
Suggested flow: **website registration + payment → auction/draft app builds team rosters → PickleLive runs the event live.**
1. Players register and pay on the website. That collects name, gender, DOB, skill/DUPR and phone, which is exactly what PickleLive's player CSV needs.
2. The auction app assigns players to teams.
3. The website, or a sync job, creates the tournament, teams and players in PickleLive through the admin API or the CSV import, then links to `/t/:slug` and the TV view.
4. The website embeds or deep-links live scores, standings and brackets using the public API and the Socket.IO events above.

## 8. Credentials & config (do not commit secrets)
- **Environment variables:**
  - `DATABASE_URL`;
  - `ADMIN_EMAIL` / `ADMIN_PASSWORD`;
  - `JWT_SECRET`;
  - optional `REF_USERNAME` / `REF_PASSWORD` (the default shared referee login; it can be changed in Admin → Settings);
  - `APP_ORIGIN`.
- The live admin and referee passwords are held by the owner. They aren't stored in this document.
