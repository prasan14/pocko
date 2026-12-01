# Pocko database verification

## Storage and API

Pocko stores user-owned workspace metadata in a private PostgreSQL schema. The workspace row holds the profile, account labels, transaction history, budget cycles, debts, goals, reviews and reminders. Typed financial postings hold a debit and a credit for the same integer paise amount. Account balances are calculated from those postings. A separate allocation ledger records signed changes to protected savings, Flex and goals.

The browser uses Supabase Auth and calls `pocko_snapshot()` to read its workspace and `pocko_command(p_command)` to write. The RPCs get the owner from the authenticated session. PostgreSQL denies browser access to the underlying tables. Each command locks the owner’s workspace and commits the command journal, postings, allocations and metadata in one transaction. The command UUID is unique for that owner. An exact retry returns the current workspace without another posting. Changing the saved command’s details with the same UUID raises an error.

The app dates entries and reviews by the Kolkata calendar. An earlier day’s review can allocate up to its unused funded allowance and the amount still available now. Credit card principal repayments move balances between accounts. Loan principal settlements update Money Owed without adding income or spending. A late expense can use unallocated money and leaves an approved review intact.

## Verify the SQL without Docker

From the project folder, install dependencies and run the tests.

```sh
npm ci
npm test
```

The tests apply the actual migrations to embedded PostgreSQL through PGlite. They model the user claim and database roles to check ledger rules, restricted table access, ownership across two users, and push eligibility. This path verifies SQL behavior. Supabase Auth, the REST gateway and concurrent requests over separate PostgreSQL connections need a running stack.

## Verify Supabase Auth and REST locally

Use a disposable local Supabase stack with Docker and the Supabase CLI. From the project folder, start the stack and inspect its local credentials.

```sh
npx supabase start
npx supabase migration up --local
npx supabase status
```

Set `POCKO_TEST_SUPABASE_PUBLISHABLE_KEY` to the local publishable key or legacy anon key. Set `POCKO_TEST_SUPABASE_URL` only if the stack uses an address other than `http://127.0.0.1:54321`. The test requires a loopback address and refuses redirects.

Set optional `POCKO_TEST_SUPABASE_SERVICE_ROLE_KEY` to the local service-role or secret key to create confirmed fixture users and delete those same users at the end. Keep this key in the test process environment. With the optional key unset, local sign-up must allow immediate password sign-in and the test reports its two generated email addresses for later cleanup.

```sh
npm run test:supabase
```

The test signs in two separate users, confirms that both start with empty workspaces, posts and retries the first user’s expense, then verifies that the second user cannot post to the first user’s account or refund their expense. Both users can save their own transaction with the same command UUID. Each snapshot shows only its owner’s data.

To check the browser flow, configure the app with the local URL and publishable key and sign in with separate browser profiles. Record an expense in the first profile, then refresh Today and Activity in the second. Switch the first profile offline while its dashboard is open, record an expense, and reconnect. Check that the same user sees one synced expense and the second user still sees only their own workspace.
