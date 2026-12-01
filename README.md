# pocko.

Pocko is an installable, mobile-first money companion for spending, budgeting and saving in rupees. Milo the Otter helps you check your plan or prepare manual entries. The ledger and daily review use the India calendar day.

## Run locally

Install Node.js 22.12 or newer. Open a terminal in this folder and run:

```sh
npm ci
npm run dev
```

Open the address Vite prints, usually `http://localhost:5173`.

| Mode | How to open it | Where the data lives |
| --- | --- | --- |
| Sample demo | Choose **Explore the demo** | Sample data and any changes stay in this browser. |
| Blank local workspace | Choose **Start a blank local workspace** with the Supabase settings unset | Start with your own name, allowance and opening balance. Data stays in this browser. |
| Supabase | Configure both public environment values and sign in | The signed-in user’s data lives in their configured Supabase database. |

Local workspaces have no account recovery or automatic backup. Export your records from **You** before clearing browser data or switching browsers. Demo workspaces and Supabase accounts have separate storage. Supabase users start with an empty ledger.

## What you can do

- **Today** shows your funded allowance, recent activity, protected savings, Flex Wallet, and a daily review you approve. For the sample ₹1,200 funded allowance with ₹440 spent, ₹760 is unused. The 70:30 split puts ₹532 into protected savings and ₹228 into Flex. Changing the split affects future reviews.
- **Activity** records manual expenses, income, transfers, and card repayments. An expense always has an underlying account, including UPI. You can add bank, cash, and credit accounts, reconcile balances, find transactions, refund expenses, and reverse supported entries. Money Owed tracks amounts borrowed or lent, partial repayments, and private reminders.
- **Plan** lets you set a daily allowance, dated budget cycles, category limits, and the savings/Flex split. You can preview a daily review, explicitly approve recovery from Flex, and release an allocation back to unallocated funds.
- **Grow** tracks funded goals, protected savings, levels, XP, streaks, and achievements. A contribution can move money between allocations or set aside unallocated money.
- **You** provides spending insights, profile and reminder controls, device/install settings, and CSV or JSON exports.
- **Ask Milo** answers a set of money questions and drafts manual expenses or income. Read-aloud and browser dictation are optional and depend on your browser. Financial questions and drafts are evaluated locally. Dictation may use your browser’s speech service.

This is a manual tracker. Pocko performs no bank login, payment initiation, auto-import, or paid AI requests.

## Install and use offline

The production service worker precaches the app shell, fonts and Milo art. Try the installable build with:

```sh
npm run build
npm run preview
```

Desktop Chromium browsers can install from the address bar or **You**. On iPhone, open the HTTPS site in Safari and choose **Share → Add to Home Screen**. Serve the deployed app over HTTPS. Localhost counts as a secure origin for testing.

Both local workspaces can reopen offline after the app has been cached. In Supabase mode an already-open, signed-in workspace can queue manual expenses in IndexedDB. Pocko posts them using the same IDs when the same user comes back online. Resolve or discard failed or pending expenses in **You** before closing a daily review. Other changes require a connection. The app shell can reopen offline, but the cloud ledger itself is kept in memory so private financial records aren’t placed in the app-shell cache. Pending expenses remain browser-local until they sync or are discarded.

## Set up Supabase

No hosted Pocko project is configured in this repository. A separate Pocko project can be connected after you verify the schema and Auth locally. These commands target a fresh local Supabase stack running in Docker.

1. Install Docker and the Supabase CLI. From this folder, use `npx supabase start`. If your CLI reports any unapplied Pocko migrations, use `npx supabase migration up --local`. Do not reset a stack that holds data you need.
2. Run `npx supabase status` and copy its API URL and **publishable** key, or the local legacy **anon** key, to `.env.local` using `.env.example` as a guide.
3. Run `npm run dev`. Create a Pocko account. If confirmation is enabled, open the email in the local mail viewer shown by `supabase status` and use its confirmation link. For hosted Auth, set the site URL and allowed redirects to the exact app origin and configure your confirmation email delivery according to your Supabase settings.
4. Verify with two users in separate browser profiles. Neither user should see the other’s workspace. Once you have a dedicated hosted Pocko project and are authorized to deploy to it, review `npx supabase db push --dry-run` against that linked project before applying the migrations. Never put a private Supabase key in a `VITE_` setting.

Build with `npm run build` and host the contents of `dist/` at the site root. Configure SPA fallback so direct links to `/activity`, `/plan`, `/grow` and `/you` return `/index.html`; serve existing assets, the web manifest and the service worker file normally. Build-time environment values need to be set on the build host. An installed app will receive a new cached shell when a new service worker activates.

### Optional Web Push

In-app reminders work independently of Web Push. For notifications when the app is closed, generate a VAPID pair with `npx web-push@3.6.7 generate-vapid-keys`. Put only the public half in `VITE_VAPID_PUBLIC_KEY` and rebuild. Give the Supabase function these **server-side** settings:

| Setting | Value |
| --- | --- |
| `POCKO_VAPID_PUBLIC_KEY`, `POCKO_VAPID_PRIVATE_KEY` | VAPID key pair |
| `POCKO_VAPID_SUBJECT` | Contact URL or `mailto:` contact |
| `POCKO_APP_ORIGINS` | Comma-separated exact HTTPS app origins |
| `POCKO_PUSH_DISPATCH_SECRET` | A distinct, randomly generated secret of at least 32 characters |

Apply the Push migration. Run `npx supabase functions serve pocko-push --no-verify-jwt --env-file <server-env-file>` locally, or deploy the function to the dedicated hosted Pocko project. The function validates each Supabase user token itself and accepts a separate secret for scheduled delivery. In **You**, enable notifications and use **Send test** from a supported browser. For scheduled delivery, configure your private scheduler to POST `{"action":"dispatch"}` to `/functions/v1/pocko-push` with `Content-Type: application/json` and the `x-pocko-dispatch` header. A daily run after 20:00 India time is sufficient. Keep the dispatch secret in your scheduler’s secret store. The lock-screen message contains generic reminder text.

## Ledger and API

Amounts are integer INR paise. An owned command ID makes a repeated submission idempotent. The cloud source of truth is a private, balanced double-entry journal plus separate allocation records for protected savings, Flex and goals. Posts are applied in one database transaction under a per-user lock. A card purchase counts as spending when it is recorded. Repaying the card moves money and reduces the liability without recording another expense. Lending reduces available funds, receivables stay out of available funds, and principal repayments stay out of income.

The authenticated browser reads `pocko_snapshot()` and writes through `pocko_command(p_command)`. The database derives every owner from the session. Browser roles have no direct write access to the ledger or Push subscription tables. CSV transaction amounts are paise and JSON exports identify the currency and units explicitly.

## Verify or revisit the design

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Set `POCKO_BROWSER` to a local Chromium executable if you prefer to use an installed browser. Playwright checks the production build on desktop and at iPhone width, including Chromium installability and offline navigation. See [Database verification](supabase/README.md) for the local engine and ownership tests.

With the local Supabase stack running, set `POCKO_TEST_SUPABASE_PUBLISHABLE_KEY` and run `npm run test:supabase` to check the complete Auth and REST flow with two users. Set the optional `POCKO_TEST_SUPABASE_SERVICE_ROLE_KEY` to confirm and clean up the two temporary test users. The test refuses non-loopback addresses and redirects.

The workspace installation command for Taste Skill is `npx skills add https://github.com/Leonxlnx/taste-skill --skill design-taste-frontend --agent codex --yes`. It is a development reference. The application uses the approved Pocko colors, Manrope, and the original Milo SVG assets in `public/milo`.
