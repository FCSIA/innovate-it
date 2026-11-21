# Innovate IT Presenter Portal

December 4, 2026 · Innovate IT: The Future Summit · America/New_York

Presenters use an individual Presenter ID and password to see their four-session agenda. Organizers use a separate organizer ID to manage rooms, publish edits, review imports and issue credentials.

## Start development

Requirements are Node.js 22 or newer, npm and an authorized Convex CLI login. From the repository root:

```powershell
npm ci
npx convex login status
npx convex deployment select rebanto-nath:innovate-it:dev/presenter-portal
npx convex dev --once --typecheck enable
npm run dev
```

Open `http://localhost:3000/login`. The select and dev commands bind this checkout to the dedicated Innovate IT project and generate Convex types in `convex/_generated`. Do not select an unrelated project. For schema-only regeneration use `npx convex codegen`.

| Setting | Where it is set |
| --- | --- |
| `CONVEX_DEPLOYMENT` | Local CLI binding in ignored `.env.local`. Set by the Convex CLI. |
| `NEXT_PUBLIC_CONVEX_URL` | Frontend build and runtime. Use the matching Convex deployment URL. |
| `PORTAL_BOOTSTRAP_PASSWORD` | Temporary deployment environment variable. Remove after first organizer creation. |
| `CONVEX_DEPLOY_KEY` | Secret for automated deployments if using CI. Use a key for the intended Innovate IT deployment. |

Convex Auth v2 signs its own sessions. The Next.js authentication routes put refresh tokens in HttpOnly cookies and use HTTPS-only cookies in production.

## Load and review the schedule

The supplied export is loaded in production (`focused-chipmunk-948`) and development (`bold-avocet-358`). In the organizer workspace use **Imports & history → Validate file → Import schedule**. The Convex project operator can also import a file before organizer bootstrap using the CLI:

```powershell
npm exec tsx scripts/stage-schedule.mts 'C:/path/to/Innovate_IT_Schedule_Dump_2026-11-17_1614.json' rebanto-nath:innovate-it:dev/presenter-portal --dry-run
npm exec tsx scripts/stage-schedule.mts 'C:/path/to/Innovate_IT_Schedule_Dump_2026-11-17_1614.json' rebanto-nath:innovate-it:dev/presenter-portal
```

The CLI stages only the selected input, applies the same server validation as the admin upload, and consumes the staging record. Each import records its result. The source export belongs outside Git. Reimports keep presenter IDs, account links and saved room edits. Double-session offerings follow the paired assignment rows when their length differs from the topic default. Review duplicate records and malformed contact emails in **Imports & history**.

## Organizer and presenter credentials

For a **new deployment**, set `PORTAL_BOOTSTRAP_PASSWORD` using the Convex dashboard or run `npx convex env set PORTAL_BOOTSTRAP_PASSWORD` and supply an organizer-selected strong password of at least 16 characters via the CLI's input. Use the CLI with the target deployment selected.

```powershell
npx convex run auth:bootstrap '{"username":"ORG-EVENT-ADMIN"}'
npx convex env remove PORTAL_BOOTSTRAP_PASSWORD
```

Bootstrap is an internal Convex function and succeeds only when the deployment has zero organizers. An organizer enters their `ORG-…` ID in the **Presenter ID** field on the shared sign-in page.

1. Open **Presenters**, find the approved presenter, and select **Issue credentials**.
2. Copy the pair from the one-time panel and deliver it privately to that presenter. Temporary passphrases contain four short words and three digits separated by spaces. Closing the panel discards its plaintext. The administrative CSV has only metadata.
3. The presenter signs in with their permanent ID, such as `P1234`, and changes the temporary passphrase before Convex returns a private schedule. Previously issued IDs still work.
4. To replace a lost password, use **Reset password → Issue new password** and privately deliver the new pair. The old credential and sessions stop working. The username, presenter record and assignments keep their existing IDs.
5. Use **Password** in the organizer masthead to change the organizer’s own password. Presenters can reach password change and sign-out from **Account**.

Convex Auth v2's username/password recipe does not currently expose an admin reset method. The gated reset transaction revokes the old identity's sessions, releases its username, enrolls a new Convex Auth identity with the same username, and relinks it to the original portal record. Enrollment uses the maintained recipe and only commits inside a protected transaction; creating an account by calling the recipe directly fails its server-side creation callback.

## Publish rooms

Create the real room catalog in **Rooms**. In **Offerings**, select a room and **Save draft**, then **Publish** when ready. A draft clear and replacement both preserve the previous published room until publication. A two-session offering reserves the room in both slots. **Discard draft** returns to the published state. Organizer activity and room changes appear under **Imports & history**.

## Checks and production

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

Set `PORTAL_TEST_SCHEDULE` to the original JSON path to include source-specific validation. The browser and Convex test suite uses synthetic fixtures. Run it on a fresh isolated anonymous local deployment with Chrome installed. On Windows, in separate terminals:

```powershell
$env:CONVEX_AGENT_MODE = 'anonymous'
npx convex dev
```

```powershell
$env:NEXT_PUBLIC_CONVEX_URL = 'http://127.0.0.1:3210'
npm run dev -- --hostname 127.0.0.1 --port 3097
```

```powershell
npm run test:integration
```

Use a separate checkout for the anonymous deployment if preserving the cloud CLI binding in your main checkout. The integration suite bootstraps a test organizer, writes test data, and saves responsive screenshots under the ignored `test-results/screens` directory.

The Vercel project is `rebantos-projects/innovate-it`. Its production environment points to `https://focused-chipmunk-948.convex.cloud`. Deploy backend changes with `npx convex deploy` from the linked Innovate IT checkout. Deploy frontend changes with `vercel deploy --prod --scope rebantos-projects` from the Vercel-linked checkout. Keep the dev and production credentials separate.

## Design

Tailwind CSS v4 exposes the Innovation Academy palette as `ia-*` theme tokens. The IA Orbit mark comes from the IA app’s approved web assets. The organizer navigation uses the Fluid Functionalism spring and pointer highlight modules under the accompanying [MIT license](FLUID-FUNCTIONALISM-LICENSE).
