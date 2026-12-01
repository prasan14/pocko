import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { demoCommand, demoSnapshot, discardExpense, enqueueExpense, flushExpenses, queuedExpenses, retryFailedExpenses } from '../src/data/storage'
import { todayDate } from '../src/domain/finance'
import type { Command, QueueableExpense } from '../src/domain/types'

it('persists each demo workspace and submits a single state change for repeated command IDs', async () => {
  const empty = await demoSnapshot('fresh')
  expect(empty.profile).toBeNull()
  const profile: Command = { id: crypto.randomUUID(), type: 'profile', name: 'Local', dailyBudget: 10_000, savingsPercent: 70, reminders: true }
  await demoCommand('fresh', profile)
  const command: Command = { type: 'account', id: crypto.randomUUID(), name: 'Local bank', kind: 'bank', date: todayDate(), openingBalance: 50_000 }
  await Promise.all([demoCommand('fresh', command), demoCommand('fresh', command)])
  expect((await demoSnapshot('fresh')).accounts).toHaveLength(1)
  expect((await demoSnapshot('sample')).profile?.name).toBe('Ananya')
  await expect(demoCommand('fresh', { ...command, openingBalance: 1 })).rejects.toThrow('different details')
})

it('replays user-scoped drafts with the original command ID and retains recoverable errors', async () => {
  const [one, two] = [crypto.randomUUID(), crypto.randomUUID()]
  const expense: QueueableExpense = { type: 'expense', id: crypto.randomUUID(), accountId: crypto.randomUUID(), date: todayDate(), amount: 3400, method: 'upi', source: 'daily', category: 'Food & drink' }
  await enqueueExpense(one, expense)
  await enqueueExpense(one, expense)
  await enqueueExpense(two, { ...expense, amount: 5600 })
  expect(await queuedExpenses(one)).toHaveLength(1)
  await flushExpenses(one, async () => { throw new Error('Network unavailable') }, () => true)
  expect(await queuedExpenses(one)).toMatchObject([{ id: expense.id, status: 'pending' }])
  await flushExpenses(one, async () => { throw new Error('Choose an account') }, () => false)
  expect(await queuedExpenses(one)).toMatchObject([{ id: expense.id, status: 'failed', error: 'Choose an account' }])
  await retryFailedExpenses(one)
  const sent: QueueableExpense[] = []
  await flushExpenses(one, async transaction => { sent.push(transaction) }, () => false)
  expect(sent).toEqual([expense])
  expect(await queuedExpenses(one)).toHaveLength(0)
  expect(await queuedExpenses(two)).toMatchObject([{ id: expense.id, command: { amount: 5600 } }])
  await discardExpense(one, expense.id)
  expect(await queuedExpenses(two)).toHaveLength(1)
})
