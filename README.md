# Innovate IT Presenter Portal

**Find your workshop, time, and room for Innovate IT: The Future Summit 2026.** The event takes place on **Friday, December 4, 2026**. All times in the portal are Eastern.

[Open the live portal](https://innovate-it-2026.vercel.app)

## For presenters

Open **Presenters**, search for your name, and tap it to see your workshops, times, and rooms. Anyone with the link can open the schedule without an account.

**Room TBD** means the organizers haven’t published a room yet. **No presentation scheduled** means you’re free during that session.

## For visitors

Open **Sessions** to browse by time. Search the selected session by workshop, presenter, or room, and filter by teacher or student workshops.

## For organizers

Choose **Organizer sign-in** and enter your organizer ID and password to open the workspace.

| I want to… | Where to go |
| --- | --- |
| Find a workshop and assign a room | **Offerings** → open the workshop → select a room → **Save draft** → **Publish** |
| Add or edit a venue room | **Rooms** |
| Check how a presenter sees the schedule | **Presenters** → open the presenter → **Preview schedule** |
| Load a revised schedule or review changes | **Imports & history** |

Presenters see a room change after you publish it. One room assignment covers both slots of a paired workshop. Convex blocks publication if the room is already booked in either slot.

The public pages expose presenter names, workshops, times, and published room details. Contact details, upload controls, and organizer activity require sign-in.

## How it works

The site runs on **Next.js and React** on Vercel. **Convex** stores the schedule, rooms, users, and audit history. The frontend subscribes to Convex so published room changes appear in open schedules without a manual refresh. The UI uses Tailwind CSS v4, the Innovation Academy palette and IA Orbit mark, and licensed Fluid Functionalism interaction components.

```mermaid
flowchart LR
  Browser["Presenter, visitor, or organizer browser"]
  Frontend["Next.js on Vercel"]
  Convex["Convex functions and database"]
  Import["Schedule export"]
  Browser -->|"Page requests and sign-in"| Frontend
  Frontend -->|"Session creation and refresh"| Convex
  Browser -->|"Public schedule and authorized organizer data"| Convex
  Import -->|"Validated organizer or CLI import"| Convex
```

| Part of the code | What it does |
| --- | --- |
| `app/` and `components/` | Sign-in, presenter schedule and account, organizer workspace, and shared styles |
| `app/auth/` and `lib/next-auth.ts` | Bridge Next.js to Convex Auth v2. The refresh token lives in an HttpOnly cookie. |
| `convex/auth.ts` and `convex/access.ts` | Handle account issuance, resets, and server-side presenter and organizer checks |
| `convex/schedule.ts` and `convex/rooms.ts` | Read presenter-specific schedules and enforce draft, publish, and room-conflict rules |
| `convex/schema.ts`, `convex/importSchedule.ts`, and `convex/parseSchedule.ts` | Define the data model and validate and import the schedule |

The source export supplies presenters, topics, sessions, assignments, and scheduled rooms. The importer recognizes co-presenters and keeps published organizer room overrides and existing account links. It reports inconsistent topic details and duplicate or malformed contacts for review.

## Run it locally

You’ll need Node.js 22 or newer, npm, and access to the Innovate IT Convex project.

```powershell
npm ci
npx convex login status
npx convex deployment select rebanto-nath:innovate-it:dev/presenter-portal
npx convex dev --once --typecheck enable
npm run dev
```

Open [localhost:3000/login](http://localhost:3000/login) and use your **development** credentials. Convex writes the selected deployment and public API URL to ignored `.env.local` and generates the types in `convex/_generated`.

### Import a schedule

Use **Imports & history → Validate file → Import schedule** in the portal. A Convex project operator can also load the export before any organizers exist:

```powershell
npm exec tsx scripts/stage-schedule.mts 'C:/path/to/schedule.json' rebanto-nath:innovate-it:dev/presenter-portal --dry-run
npm exec tsx scripts/stage-schedule.mts 'C:/path/to/schedule.json' rebanto-nath:innovate-it:dev/presenter-portal
```

Pass the intended deployment explicitly. Keep the source export and credentials outside Git.

### Create the first organizer on a new deployment

Set `PORTAL_BOOTSTRAP_PASSWORD` in the target Convex deployment using the dashboard or the CLI’s interactive input. Use a password of at least 16 characters. With the target selected, run:

```powershell
npx convex run auth:bootstrap '{"username":"ORG-EVENT-ADMIN"}'
npx convex env remove PORTAL_BOOTSTRAP_PASSWORD
```

Bootstrap succeeds only on a deployment that has no organizers. The existing development and production deployments already have separate organizer credentials.

## Test and deploy

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

Set `PORTAL_TEST_SCHEDULE` to the original JSON file to include source-specific validation. For browser and authentication tests, start a fresh anonymous Convex deployment on `127.0.0.1:3210` in a separate checkout. Start Next.js on `127.0.0.1:3097` with `NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:3210`, then run `npm run test:integration` with Chrome installed. The suite uses fixture data and writes screenshots under `test-results/screens`.

### Production release

The [Production deploy workflow](.github/workflows/production.yml) runs on pushes to `main`. It validates the application, deploys the Convex functions, then uploads the frontend to the existing Vercel project with the Vercel CLI. It verifies that the former portal redirects to [Innovate IT on fcsia.com](https://fcsia.com/apps/innovateit). The workflow can also be run manually from **Actions → Production deploy** on `main`.

This is the same deployment approach used by [IA App](https://github.com/FCSIA/ia-app/blob/main/.github/workflows/prod.yml). GitHub Actions drives the release because Vercel Hobby’s native Git integration cannot deploy from a private organization repository. [Vercel Git documentation](https://vercel.com/docs/git#using-hobby-teams)

| GitHub Actions setting | Purpose |
| --- | --- |
| Variable `NEXT_PUBLIC_CONVEX_URL` | Production Convex URL used for validation. Keep it in sync with the Vercel production environment. |
| Variables `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` | Target the existing `rebantos-projects/innovate-it` Vercel project. |
| Secret `CONVEX_DEPLOY_KEY` | Authorizes code deployment to Innovate IT’s production Convex deployment. |
| Secret `VERCEL_TOKEN` | Authorizes the Vercel CLI to upload the frontend. |

For a manual release from a linked local checkout, run `npx convex deploy` for backend changes and `vercel deploy --prod --scope rebantos-projects` for frontend changes. Verify the production target before running either command.

The Fluid Functionalism modules are distributed under the [MIT license](FLUID-FUNCTIONALISM-LICENSE). Temporary passphrases draw from the [EFF short word list](https://www.eff.org/deeplinks/2016/07/new-wordlists-random-passphrases).
