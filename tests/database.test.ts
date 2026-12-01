import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { expect, test } from 'vitest'
import { todayDate } from '../src/domain/finance'
import type { Command, State } from '../src/domain/types'

const userA = '20000000-0000-4000-8000-000000000001'
const userB = '20000000-0000-4000-8000-000000000002'
const key = (number: number) => `30000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const date = todayDate()

test('Postgres balances reviews and payments while isolating two authenticated users', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to anon, authenticated, service_role;
      insert into auth.users values ('${userA}'), ('${userB}');
    `)
    const migrations = new URL('../supabase/migrations/', import.meta.url)
    for (const file of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
      await db.exec(await readFile(new URL(file, migrations), 'utf8'))
    }

    async function signIn(owner: string) {
      await db.exec('reset role')
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [owner])
      await db.exec('set role authenticated')
    }
    async function rpc(sql: string, arguments_: unknown[] = []): Promise<State> {
      return (await db.query<{ state: State }>(sql, arguments_)).rows[0].state
    }
    const read = () => rpc('select public.pocko_snapshot() as state')
    const run = (command: Command) => rpc('select public.pocko_command($1::jsonb) as state', [JSON.stringify(command)])

    await db.exec('set role anon')
    await expect(read()).rejects.toThrow(/permission denied|sign in|authentication/i)
    await signIn(userA)
    expect((await read()).profile).toBeNull()
    await expect(db.query('select state from pocko_private.workspaces')).rejects.toThrow(/permission denied/)
    const profile = { id: key(1), type: 'profile', name: 'Pocko A', dailyBudget: 120000, savingsPercent: 70, reminders: true } as const
    await run(profile)
    const bank = key(2)
    const card = key(3)
    await run({ id: bank, type: 'account', name: 'Bank A', kind: 'bank', openingBalance: 400000, date })
    await run({ id: card, type: 'account', name: 'Card A', kind: 'credit', openingBalance: 0, date })
    const expense = { id: key(4), type: 'expense', accountId: bank, amount: 44000, date, category: 'Food & drink', method: 'upi', source: 'daily' } as const
    expect((await run(expense)).accounts.find(row => row.id === bank)?.balance).toBe(356000)
    expect((await run(expense)).accounts.find(row => row.id === bank)?.balance).toBe(356000)
    await expect(run({ ...expense, amount: 45000 })).rejects.toThrow()
    const reviewed = await run({ id: key(5), type: 'review', date })
    expect(reviewed.reviews).toEqual([expect.objectContaining({ funded: 120000, spent: 44000, savings: 53200, flex: 22800 })])
    expect(reviewed.allocations).toEqual(expect.arrayContaining([
      expect.objectContaining({ bucket: 'savings', delta: 53200 }),
      expect.objectContaining({ bucket: 'flex', delta: 22800 }),
    ]))

    await run({ ...expense, id: key(6), amount: 10000, source: 'flex' })
    await run({ ...expense, id: key(7), accountId: card, amount: 30000, method: 'card' })
    const paid = await run({ id: key(8), type: 'card-payment', accountId: bank, toAccountId: card, amount: 12000, date })
    expect(paid.accounts.find(row => row.id === card)?.balance).toBe(-18000)
    expect(paid.transactions.filter(row => row.kind === 'expense')).toHaveLength(3)

    const debt = key(9)
    await run({ id: debt, type: 'debt', date, direction: 'lent', amount: 50000, accountId: bank, person: 'Riya' })
    const received = await run({ id: key(10), type: 'settle', date, amount: 20000, accountId: bank, debtId: debt })
    expect(received.debts[0]?.remaining).toBe(30000)
    expect(received.transactions.every(row => row.kind !== 'income')).toBe(true)

    await signIn(userB)
    expect((await read()).accounts).toEqual([])
    expect((await read()).transactions).toEqual([])
    await run({ ...profile, name: 'Pocko B', reminders: false })
    await expect(run({ ...expense, id: key(11) })).rejects.toThrow()
    await expect(run({ id: key(12), type: 'refund', referenceId: expense.id, amount: 100, date })).rejects.toThrow()
    const ownBank = key(20)
    await run({ id: ownBank, type: 'account', name: 'Bank B', kind: 'bank', openingBalance: 100000, date })
    expect((await run({ ...expense, accountId: ownBank })).accounts[0]?.balance).toBe(56000)
    await signIn(userA)
    expect((await read()).profile?.name).toBe('Pocko A')
    expect((await read()).accounts.map(row => row.id)).not.toContain(ownBank)
    await run({ id: key(21), type: 'reminder', date, text: 'Check repayment' })
    await db.exec('set role service_role')
    for (const [owner, suffix] of [[userA, 'a'], [userB, 'b']]) {
      const endpoint = 'https://fcm.googleapis.com/pocko-test/' + suffix
      await db.query('select public.pocko_register_push_device($1, $2, $3::jsonb)', [owner, endpoint, JSON.stringify({ endpoint })])
    }
    expect((await db.query('select endpoint from public.pocko_claim_push_devices()')).rows)
      .toEqual([{ endpoint: 'https://fcm.googleapis.com/pocko-test/a' }])
  } finally {
    await db.close()
  }
}, 20_000)
