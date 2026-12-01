import { z } from 'zod'
import { availableLiquidity, bucketBalance, selectToday, todayDate } from './finance'
import { MAX_PAISE } from './money'
import { transactionPostings } from './postings'
import { categories } from './types'
import type { Account, Allocation, Command, State, Transaction } from './types'

const uuid = z.string().uuid()
const date = z.string().refine(value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '9999-12-31') return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value
}, 'Choose a valid date.')
const name = z.string().trim().min(1).max(80)
const note = z.string().trim().max(300).optional()
const positive = z.number().int().positive().max(MAX_PAISE)
const amount = z.number().int().min(0).max(MAX_PAISE)
const signed = z.number().int().min(-MAX_PAISE).max(MAX_PAISE)
const category = z.enum(categories)
const account = { accountId: uuid }
const dated = { id: uuid, date, note }

export const commandSchema = z.discriminatedUnion('type', [
  z.object({ id: uuid, type: z.literal('profile'), name, dailyBudget: amount, savingsPercent: z.number().int().min(0).max(100), reminders: z.boolean() }),
  z.object({ id: uuid, type: z.literal('account'), name, kind: z.enum(['bank', 'cash', 'credit']), openingBalance: signed, date }),
  z.object({ ...dated, ...account, type: z.literal('expense'), amount: positive, category, method: z.enum(['upi', 'cash', 'card', 'bank', 'other']), source: z.enum(['daily', 'flex']) }),
  z.object({ ...dated, ...account, type: z.literal('income'), amount: positive }),
  z.object({ ...dated, ...account, type: z.literal('transfer'), amount: positive, toAccountId: uuid }),
  z.object({ ...dated, ...account, type: z.literal('card-payment'), amount: positive, toAccountId: uuid }),
  z.object({ ...dated, type: z.literal('review'), recovery: amount.optional() }),
  z.object({ ...dated, ...account, type: z.literal('debt'), amount: positive, direction: z.enum(['lent', 'borrowed']), person: name, dueDate: date.optional() }),
  z.object({ ...dated, ...account, type: z.literal('settle'), amount: positive, debtId: uuid }),
  z.object({ ...dated, type: z.literal('refund'), amount: positive, referenceId: uuid }),
  z.object({ ...dated, type: z.literal('reverse'), referenceId: uuid }),
  z.object({ ...dated, ...account, type: z.literal('reconcile'), actualBalance: signed }),
  z.object({ id: uuid, type: z.literal('category-budget'), category, limit: amount }),
  z.object({ id: uuid, type: z.literal('cycle'), name, startDate: date, endDate: date, dailyBudget: amount, limit: positive }),
  z.object({ id: uuid, type: z.literal('goal'), name, target: positive, dueDate: date.optional() }),
  z.object({ ...dated, type: z.literal('contribute'), goalId: uuid, amount: positive, from: z.enum(['savings', 'flex', 'unallocated']) }),
  z.object({ ...dated, type: z.literal('release'), amount: positive, from: z.enum(['savings', 'flex']) }),
  z.object({ id: uuid, type: z.literal('reminder'), date, text: z.string().trim().min(1).max(240), debtId: uuid.optional() }),
  z.object({ id: uuid, type: z.literal('complete-reminder'), reminderId: uuid }),
])

export class CommandError extends Error {
  constructor(message: string) { super(message); this.name = 'CommandError' }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new CommandError(message)
}

export function validatedCommand(input: Command): Command {
  const result = commandSchema.safeParse(input)
  if (!result.success) throw new CommandError(result.error.issues[0]?.message ?? 'Check the details and try again.')
  return result.data
}

export function commandFingerprint(command: Command) {
  return JSON.stringify(Object.fromEntries(Object.entries(command).sort(([first], [second]) => first.localeCompare(second))))
}

function findAccount(state: State, id: string): Account {
  const account = state.accounts.find(row => row.id === id)
  assert(account, 'Choose an existing account.')
  return account
}

function findTransaction(state: State, id: string): Transaction {
  const transaction = state.transactions.find(row => row.id === id)
  assert(transaction, 'Choose an existing ledger entry.')
  return transaction
}

function allocation(state: State, { id, date, bucket, delta, reason, goalId, referenceId }: Allocation) {
  if (delta !== 0) state.allocations.unshift({ id: `${id}:${bucket}`, date, bucket, delta, reason, goalId, referenceId })
}

function post(state: State, transaction: Transaction, original?: Transaction, calibrating = false) {
  for (const posting of transactionPostings(transaction, original)) {
    const account = state.accounts.find(row => row.id === posting.ledgerAccount)
    if (!account) continue
    const balance = account.balance + posting.paise
    assert(Number.isSafeInteger(balance) && Math.abs(balance) <= MAX_PAISE, 'The resulting account balance is too large.')
    assert(calibrating || account.kind === 'credit' || posting.paise >= 0 || balance >= 0, `There is not enough money in ${account.name}.`)
    account.balance = balance
  }
  state.transactions.unshift(transaction)
}

function protectAllocations(state: State, before: number) {
  const reserved = bucketBalance(state, 'savings') + bucketBalance(state, 'flex') + bucketBalance(state, 'goal')
  assert(reserved === 0 || availableLiquidity(state) >= Math.min(before, 0), 'That would use money already allocated to savings, Flex or goals. Release funds first.')
}

export function applyCommand(previous: State, input: Command, asOf = todayDate()): State {
  const command = validatedCommand(input)
  if ('date' in command && command.type !== 'reminder') assert(command.date <= asOf, 'Choose today or an earlier date.')
  assert(previous.profile || command.type === 'profile', 'Complete your profile first.')
  const state = structuredClone(previous)
  const before = availableLiquidity(state)
  const dated = { date: 'date' in command ? command.date : asOf, note: 'note' in command ? command.note ?? '' : '', id: command.id }

  switch (command.type) {
    case 'profile': {
      const { name, dailyBudget, savingsPercent, reminders } = command
      state.profile = { name, dailyBudget, savingsPercent, reminders }
      break
    }
    case 'account': {
      const { id, name, kind, openingBalance, date: openingDate } = command
      assert((kind !== 'cash' || openingBalance >= 0) && (kind !== 'credit' || openingBalance <= 0), 'Check the opening balance for that account type.')
      state.accounts.push({ id, name, kind, openingBalance, openingDate, balance: openingBalance })
      break
    }
    case 'expense': {
      const { amount, accountId, category, method, source } = command
      const selected = findAccount(state, accountId)
      assert(method !== 'upi' || selected.kind !== 'cash', 'Choose a bank account or credit card for UPI.')
      assert(method !== 'cash' || selected.kind === 'cash', 'Choose a cash account for a cash payment.')
      if (source === 'flex') {
        assert(bucketBalance(state, 'flex') >= amount, 'There is not enough in your Flex Wallet.')
        allocation(state, { ...dated, bucket: 'flex', delta: -amount, reason: 'expense', referenceId: command.id })
      }
      post(state, { ...dated, kind: 'expense', amount, accountId, category, method, source })
      protectAllocations(state, before)
      break
    }
    case 'income': {
      const selected = findAccount(state, command.accountId)
      assert(selected.kind !== 'credit', 'Choose a bank or cash account for income.')
      post(state, { ...dated, kind: 'income', amount: command.amount, accountId: selected.id })
      break
    }
    case 'transfer':
    case 'card-payment': {
      const source = findAccount(state, command.accountId)
      const target = findAccount(state, command.toAccountId)
      assert(source.id !== target.id, 'Choose two different accounts.')
      assert(source.kind !== 'credit', 'Choose a bank or cash account to pay from.')
      if (command.type === 'card-payment') {
        assert(target.kind === 'credit', 'Choose a credit card to repay.')
        assert(command.amount <= -target.balance, 'That amount exceeds the card balance due.')
      } else assert(target.kind !== 'credit', 'Use Card payment to pay a credit card.')
      post(state, { ...dated, kind: command.type, amount: command.amount, accountId: source.id, toAccountId: target.id })
      break
    }
    case 'review': {
      assert(!state.reviews.some(entry => entry.date === command.date), 'This day already has a completed review.')
      const allowance = selectToday(state, command.date)
      const recovery = command.recovery ?? 0
      assert(recovery <= allowance.recoveryAvailable, 'The recovery amount exceeds the shortfall or your Flex Wallet.')
      const { spent, funded, overspent: shortfall, projectedSavings: savings, projectedFlex: flex } = allowance
      allocation(state, { ...dated, bucket: 'savings', delta: savings, reason: 'review', referenceId: command.id })
      allocation(state, { ...dated, bucket: 'flex', delta: flex || -recovery, reason: recovery ? 'recovery' : 'review', referenceId: command.id })
      state.reviews.unshift({ date: command.date, spent, funded, savings, flex, shortfall, recovery })
      break
    }
    case 'debt': {
      const selected = findAccount(state, command.accountId)
      assert(selected.kind !== 'credit', 'Choose a bank or cash account for money owed.')
      assert(!command.dueDate || command.dueDate >= command.date, 'Choose a due date on or after the entry date.')
      const { id, date, amount, direction, person, dueDate } = command
      state.debts.unshift({ id, person, direction, amount, remaining: amount, date, dueDate, note: command.note ?? '' })
      post(state, { ...dated, kind: direction === 'lent' ? 'lend' : 'borrow', amount, accountId: selected.id, debtId: id })
      protectAllocations(state, before)
      break
    }
    case 'settle': {
      const selected = findAccount(state, command.accountId)
      assert(selected.kind !== 'credit', 'Choose a bank or cash account for a repayment.')
      const debt = state.debts.find(row => row.id === command.debtId)
      assert(debt, 'Choose an existing money owed record.')
      assert(command.date >= debt.date, 'Choose a date on or after the original entry.')
      assert(command.amount <= debt.remaining, 'That amount exceeds the balance due.')
      debt.remaining -= command.amount
      post(state, { ...dated, kind: debt.direction === 'lent' ? 'collect' : 'repay', amount: command.amount, accountId: selected.id, debtId: debt.id })
      protectAllocations(state, before)
      break
    }
    case 'refund':
    case 'reverse': {
      const original = findTransaction(state, command.referenceId)
      const refunds = state.transactions.filter(row => row.kind === 'refund' && row.referenceId === original.id).reduce((sum, row) => sum + row.amount, 0)
      assert(command.date >= original.date, 'Choose a date on or after the original entry.')
      assert(!state.transactions.some(row => row.kind === 'reversal' && row.referenceId === original.id), 'This entry was already reversed.')
      if (command.type === 'refund') {
        assert(original.kind === 'expense', 'You can refund an expense.')
        assert(command.amount <= original.amount - refunds, 'That amount exceeds the refundable balance.')
      } else {
        assert(['expense', 'income', 'transfer', 'card-payment'].includes(original.kind), 'This type of entry cannot be reversed.')
        assert(refunds === 0, 'A partially refunded expense can be refunded for its remaining value.')
      }
      const amount = command.type === 'refund' ? command.amount : original.amount
      const kind = command.type === 'refund' ? 'refund' : 'reversal'
      post(state, {
        ...dated, kind, amount, accountId: original.accountId, toAccountId: original.toAccountId, referenceId: original.id,
        category: original.category, source: original.source, method: original.method,
      }, original)
      if (original.kind === 'expense' && original.source === 'flex') {
        const restored = Math.max(0, Math.min(amount, availableLiquidity(state) - Math.max(0, before)))
        allocation(state, { ...dated, bucket: 'flex', delta: restored, reason: kind, referenceId: command.id })
      }
      protectAllocations(state, before)
      break
    }
    case 'reconcile': {
      const selected = findAccount(state, command.accountId)
      const { id, date, actualBalance } = command
      assert(selected.kind !== 'cash' || actualBalance >= 0, 'Cash cannot have a negative balance.')
      state.reconciliations.unshift({ id, date, accountId: selected.id, actualBalance, previousBalance: selected.balance, note: command.note ?? '' })
      const difference = actualBalance - selected.balance
      if (difference !== 0) post(state, { ...dated, kind: 'adjustment', amount: difference, accountId: selected.id }, undefined, true)
      break
    }
    case 'category-budget': {
      const { category, limit } = command
      state.categoryBudgets = state.categoryBudgets.filter(row => row.category !== category)
      state.categoryBudgets.push({ category, limit })
      break
    }
    case 'cycle': {
      const { id, name, startDate, endDate, dailyBudget, limit } = command
      assert(startDate <= endDate, 'Choose an end date on or after the start date.')
      assert(!state.cycles.some(row => row.startDate <= endDate && row.endDate >= startDate), 'Budget cycles cannot overlap.')
      state.cycles.unshift({ id, name, startDate, endDate, dailyBudget, limit })
      break
    }
    case 'goal': {
      const { id, name, target, dueDate } = command
      state.goals.unshift({ id, name, target, saved: 0, dueDate })
      break
    }
    case 'contribute': {
      const goal = state.goals.find(row => row.id === command.goalId)
      assert(goal, 'Choose an existing goal.')
      assert(command.amount <= goal.target - goal.saved, 'That amount exceeds the rest of the goal.')
      const fromBalance = command.from === 'unallocated' ? before : bucketBalance(state, command.from)
      assert(command.amount <= fromBalance, 'There is not enough in that funding source.')
      if (command.from !== 'unallocated') allocation(state, { ...dated, bucket: command.from, delta: -command.amount, reason: 'contribution', referenceId: command.id })
      allocation(state, { ...dated, bucket: 'goal', delta: command.amount, reason: 'contribution', goalId: goal.id, referenceId: command.id })
      goal.saved += command.amount
      break
    }
    case 'release': {
      assert(command.amount <= bucketBalance(state, command.from), 'There is not enough in that funding source.')
      allocation(state, { ...dated, bucket: command.from, delta: -command.amount, reason: 'release', referenceId: command.id })
      break
    }
    case 'reminder': {
      const { id, date, text, debtId } = command
      assert(!debtId || state.debts.some(row => row.id === debtId), 'Choose an existing money owed record.')
      state.reminders.unshift({ id, date, text, debtId, completed: false })
      break
    }
    case 'complete-reminder': {
      const reminder = state.reminders.find(row => row.id === command.reminderId)
      assert(reminder, 'Choose an existing reminder.')
      reminder.completed = true
      break
    }
  }

  return state
}
