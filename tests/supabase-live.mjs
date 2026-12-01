// Run with Node against a disposable, migrated local Supabase stack.
// POCKO_TEST_SUPABASE_URL defaults to http://127.0.0.1:54321.
// POCKO_TEST_SUPABASE_PUBLISHABLE_KEY is required. A legacy anon key also works.
// POCKO_TEST_SUPABASE_SERVICE_ROLE_KEY is optional. With it, the test creates
// confirmed users and removes both at the end. Without it, local sign-up must
// allow immediate sign-in and the two generated local fixture users will remain.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { createClient } from '@supabase/supabase-js'

const allowedHosts = new Set(['localhost', '127.0.0.1', '[::1]'])
const allowedAddresses = new Set(['127.0.0.1', '::1'])

async function localOrigin(input) {
  const url = new URL(input)
  assert(
    (url.protocol === 'http:' || url.protocol === 'https:') && allowedHosts.has(url.hostname) &&
    !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash,
    'This test requires a loopback URL such as http://127.0.0.1:54321.',
  )
  if (url.hostname === 'localhost') {
    const endpoints = await lookup('localhost', { all: true })
    assert(endpoints.length && endpoints.every(endpoint => allowedAddresses.has(endpoint.address)), 'localhost must resolve only to loopback addresses.')
  }
  return url.origin
}

function javascriptClient(origin, key) {
  return createClient(origin, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => {
      const request = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
      assert.equal(request.origin, origin, 'Refusing to send local credentials to a different origin.')
      return fetch(input, { ...init, redirect: 'error' })
    } },
  })
}

function success(response, action) {
  if (response.error) throw new Error(`${action} failed: ${response.error.message}`)
  return response.data
}

function command(client, details) { return client.rpc('pocko_command', { p_command: details }) }
async function execute(client, details) { return success(await command(client, details), details.type) }
async function snapshot(client) { return success(await client.rpc('pocko_snapshot'), 'Load workspace') }

function assertEmpty(state) {
  assert.equal(state.profile, null)
  assert.deepEqual(state.accounts, [])
  assert.deepEqual(state.transactions, [])
  assert.deepEqual(state.allocations, [])
}

async function verifyAccount(origin, publicKey, admin, created, label) {
  const client = javascriptClient(origin, publicKey)
  const email = `pocko-${label}-${randomUUID()}@example.com`
  const password = `${randomUUID()}!Aa9`
  if (admin) {
    const { user } = success(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'Create confirmed local fixture')
    assert.equal(user?.email, email, 'The created fixture must match the generated address.')
    created.push({ id: user.id, email })
  } else {
    const { user, session } = success(await client.auth.signUp({ email, password }), 'Sign up local fixture')
    assert.equal(user?.email, email, 'The created fixture must match the generated address.')
    created.push({ id: user.id, email })
    assert(session, 'Local sign-up requires confirmation. Provide the optional service role key to create confirmed fixtures with cleanup.')
  }
  const session = success(await client.auth.signInWithPassword({ email, password }), 'Sign in local fixture')
  assert.equal(session.user?.id, created.at(-1).id)
  assert(session.session?.access_token, 'Sign-in must return a user session.')
  return client
}

async function verifyWorkspaces(first, second) {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  assertEmpty(await snapshot(first))
  assertEmpty(await snapshot(second))

  const a = randomUUID()
  const b = randomUUID()
  await execute(first, { id: randomUUID(), type: 'profile', name: 'Local A', dailyBudget: 120_000, savingsPercent: 70, reminders: true })
  await execute(first, { id: a, type: 'account', name: 'Local bank A', kind: 'bank', openingBalance: 200_000, date })
  const expense = { id: randomUUID(), type: 'expense', amount: 21_550, accountId: a, date, category: 'Food & drink', method: 'upi', source: 'daily', note: 'Local purchase A' }
  await execute(first, expense)
  await execute(first, expense)
  assert((await command(first, { ...expense, amount: 21_551 })).error, 'An idempotency key cannot change the amount for its owner.')

  const firstState = await snapshot(first)
  assert.equal(firstState.profile?.name, 'Local A')
  assert.deepEqual(firstState.accounts.map(row => [row.id, row.balance]), [[a, 178_450]])
  assert.deepEqual(firstState.transactions.map(row => [row.id, row.accountId, row.amount]), [[expense.id, a, 21_550]])
  assertEmpty(await snapshot(second))

  await execute(second, { id: randomUUID(), type: 'profile', name: 'Local B', dailyBudget: 80_000, savingsPercent: 70, reminders: true })
  await execute(second, { id: b, type: 'account', name: 'Local bank B', kind: 'bank', openingBalance: 100_000, date })
  assert((await command(second, { ...expense, id: randomUUID() })).error, 'A second user cannot post to the first user’s account.')
  assert((await command(second, { type: 'refund', id: randomUUID(), amount: 100, date, referenceId: expense.id })).error, 'A second user cannot reference the first user’s expense.')

  await execute(second, { ...expense, accountId: b, amount: 10_125, note: 'Local purchase B' })
  const secondState = await snapshot(second)
  assert.equal(secondState.profile?.name, 'Local B')
  assert.deepEqual(secondState.accounts.map(row => [row.id, row.balance]), [[b, 89_875]])
  assert.deepEqual(secondState.transactions.map(row => [row.id, row.accountId, row.amount]), [[expense.id, b, 10_125]])
  assert.deepEqual((await snapshot(first)).transactions.map(row => [row.id, row.accountId, row.amount]), [[expense.id, a, 21_550]])
}

async function main() {
  const origin = await localOrigin(process.env.POCKO_TEST_SUPABASE_URL || 'http://127.0.0.1:54321')
  const publicKey = process.env.POCKO_TEST_SUPABASE_PUBLISHABLE_KEY?.trim()
  assert(publicKey, 'Set POCKO_TEST_SUPABASE_PUBLISHABLE_KEY for the local stack.')
  const serviceKey = process.env.POCKO_TEST_SUPABASE_SERVICE_ROLE_KEY?.trim()
  const admin = serviceKey ? javascriptClient(origin, serviceKey) : null
  const created = []
  const anonymous = javascriptClient(origin, publicKey)
  assert((await anonymous.rpc('pocko_snapshot')).error, 'Unauthenticated requests must not see a workspace.')
  try {
    const first = await verifyAccount(origin, publicKey, admin, created, 'a')
    const second = await verifyAccount(origin, publicKey, admin, created, 'b')
    await verifyWorkspaces(first, second)
    console.log('Supabase Auth and REST checks passed for the two local users.')
  } finally {
    if (admin) {
      for (const user of created.reverse()) {
        try {
          success(await admin.auth.admin.deleteUser(user.id), 'Remove generated local fixture')
        } catch (error) {
          process.exitCode = 1
          console.error(`Could not remove generated local fixture ${user.email}: ${error.message}`)
        }
      }
    } else if (created.length) {
      console.log(`Retained generated fixture users in the local stack: ${created.map(user => user.email).join(', ')}`)
    }
  }
}

main().catch(error => {
  process.exitCode = 1
  console.error(error.message)
})
