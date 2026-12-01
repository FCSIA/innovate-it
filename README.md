# Innovate IT Presenter Portal

**Find your workshop, time, and room for Innovate IT: The Future Summit 2026.** The event takes place on **Friday, December 4, 2026**. All times in the portal are Eastern.

[Open the live portal](https://innovate-it-2026.vercel.app/login)

## For presenters

1. Get your **Presenter ID** and temporary passphrase from an event organizer. New IDs look like `P1234`.
2. Sign in and choose a new password on your first visit.
3. Open **Your schedule** to see your workshops across all four sessions. Print the agenda if you want a paper copy.

**Room TBD** means you have a workshop and its room hasn’t been published yet. **No presentation scheduled** means you’re free during that session. If you lose your credentials, ask an organizer for a reset.

## For organizers

Sign in with your organizer ID in the same **Presenter ID** field. The portal will open the organizer workspace.

| I want to… | Where to go |
| --- | --- |
| Find a workshop and assign a room | **Offerings** → open the workshop → select a room → **Save draft** → **Publish** |
| Add or edit a venue room | **Rooms** |
| Give a presenter access or reset their password | **Presenters** → open the presenter → **Issue credentials** or **Reset password** |
| Check how a presenter sees the schedule | **Presenters** → open the presenter → **Preview schedule** |
| Load a revised schedule or review changes | **Imports & history** |

Presenters see a room change after you publish it. One room assignment covers both slots of a paired workshop. Convex blocks publication if the room is already booked in either slot.

Each temporary passphrase has four short words and three digits. Copy it from the one-time panel and share it privately. A reset ends the presenter’s previous sessions and keeps their ID. Existing issued IDs continue to work. The presenter CSV contains account and scheduling metadata only.

## How it works

The site runs on **Next.js and React** on Vercel. **Convex** stores the schedule, rooms, users, and audit history. The frontend subscribes to Convex so published room changes appear in open schedules without a manual refresh. The UI uses Tailwind CSS v4, the Innovation Academy palette and IA Orbit mark, and licensed Fluid Functionalism interaction components.

```mermaid
flowchart LR
  Browser["Presenter or organizer browser"]
  Frontend["Next.js on Vercel"]
  Convex["Convex functions and database"]
  Import["Schedule export"]
  Browser -->|"Page requests and sign-in"| Frontend
  Frontend -->|"Session creation and refresh"| Convex
  Browser -->|"Authenticated data and live updates"| Convex
  Import -->|"Validated organizer or CLI import"| Convex
```

| Part of the code | What it does |
| --- | --- |
| `app/` and `components/` | Sign-in, presenter schedule and account, organizer workspace, and shared styles |
| `app/auth/` and `lib/next-auth.ts` | Bridge Next.js to Convex Auth v2. The refresh token lives in an HttpOnly cookie. |
| `convex/auth.ts` and `convex/access.ts` | Handle account issuance, resets, and server-side presenter and organizer checks |
| `convex/schedule.ts` and `convex/rooms.ts` | Read presenter-specific schedules and enforce draft, publish, and room-conflict rules |
| `convex/schema.ts`, `convex/importSchedule.ts`, and `convex/parseSchedule.ts` | Define the data model and validate and import the schedule |

The schedule export supplies presenters, topics, sessions, and assignments. Organizers manage rooms separately. Importing a revised export preserves matching presenter IDs, account links, and room edits. The import reports issues such as duplicate contact emails and never joins accounts based on email alone.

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

The [Production deploy workflow](.github/workflows/production.yml) runs on pushes to `main`. It validates the application, deploys the Convex functions, then uploads the frontend to the existing Vercel project with the Vercel CLI. It finishes by checking the live sign-in page. The workflow can also be run manually from **Actions → Production deploy** on `main`.

This is the same deployment approach used by [IA App](https://github.com/FCSIA/ia-app/blob/main/.github/workflows/prod.yml). GitHub Actions drives the release because Vercel Hobby’s native Git integration cannot deploy from a private organization repository. [Vercel Git documentation](https://vercel.com/docs/git#using-hobby-teams)

| GitHub Actions setting | Purpose |
| --- | --- |
| Variable `NEXT_PUBLIC_CONVEX_URL` | Production Convex URL used for validation. Keep it in sync with the Vercel production environment. |
| Variables `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` | Target the existing `rebantos-projects/innovate-it` Vercel project. |
| Secret `CONVEX_DEPLOY_KEY` | Authorizes code deployment to Innovate IT’s production Convex deployment. |
| Secret `VERCEL_TOKEN` | Authorizes the Vercel CLI to upload the frontend. |

For a manual release from a linked local checkout, run `npx convex deploy` for backend changes and `vercel deploy --prod --scope rebantos-projects` for frontend changes. Verify the production target before running either command.

The Fluid Functionalism modules are distributed under the [MIT license](FLUID-FUNCTIONALISM-LICENSE). Temporary passphrases draw from the [EFF short word list](https://www.eff.org/deeplinks/2016/07/new-wordlists-random-passphrases).
