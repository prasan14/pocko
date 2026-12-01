import { applyCommand } from '../domain/commands'
import { emptyState, shiftDate, todayDate } from '../domain/finance'
import type { CommandInput, State } from '../domain/types'

export function seedDemo(date = todayDate()): State {
  let state = emptyState()
  let sequence = 1
  function add(input: CommandInput) {
    const id = `f5aa5120-4318-419a-9015-${String(sequence++).padStart(12, '0')}`
    state = applyCommand(state, { ...input, id }, date)
    return id
  }
  const earlier = shiftDate(date, -12)
  add({ type: 'profile', name: 'Ananya', dailyBudget: 120_000, savingsPercent: 70, reminders: true })
  const bank = add({ type: 'account', name: 'HDFC Savings', kind: 'bank', openingBalance: 1_925_000, date: earlier })
  const cash = add({ type: 'account', name: 'Cash Wallet', kind: 'cash', openingBalance: 260_000, date: earlier })
  const card = add({ type: 'account', name: 'ICICI Credit Card', kind: 'credit', openingBalance: -235_000, date: earlier })
  add({ type: 'income', accountId: bank, amount: 3_650_000, date: earlier, note: 'Salary' })
  add({ type: 'card-payment', accountId: bank, toAccountId: card, amount: 70_000, date: shiftDate(date, -10), note: 'Card payment' })

  const recent = [
    { days: 6, amount: 36_000, category: 'Shopping', note: 'Bookshop' },
    { days: 5, amount: 55_500, category: 'Bills', note: 'Mobile plan' },
    { days: 4, amount: 66_000, category: 'Food & drink', note: 'Groceries' },
    { days: 3, amount: 31_000, category: 'Food & drink', note: 'Dinner with friends' },
    { days: 2, amount: 42_000, category: 'Transport', note: 'Metro recharge' },
    { days: 1, amount: 34_500, category: 'Food & drink', note: 'Coffee and lunch' },
  ] as const
  for (const item of recent) {
    const day = shiftDate(date, -item.days)
    add({ type: 'expense', accountId: bank, amount: item.amount, category: item.category, date: day, note: item.note, method: 'upi', source: 'daily' })
    add({ type: 'review', date: day })
  }
  const trip = add({ type: 'goal', name: 'Goa getaway', target: 1_500_000, dueDate: shiftDate(date, 47) })
  const safety = add({ type: 'goal', name: 'Emergency fund', target: 3_000_000 })
  add({ type: 'contribute', goalId: trip, amount: 450_000, from: 'unallocated', date: shiftDate(date, -2) })
  add({ type: 'contribute', goalId: safety, amount: 860_000, from: 'unallocated', date: shiftDate(date, -2) })
  const lent = add({ type: 'debt', accountId: bank, direction: 'lent', person: 'Riya', amount: 150_000, date: shiftDate(date, -5), dueDate: shiftDate(date, 2), note: 'Tickets' })
  add({ type: 'settle', accountId: bank, debtId: lent, amount: 30_000, date: shiftDate(date, -3), note: 'First part back' })
  add({ type: 'debt', accountId: cash, direction: 'borrowed', person: 'Arjun', amount: 65_000, date: shiftDate(date, -2), dueDate: shiftDate(date, 5), note: 'Split dinner' })
  add({ type: 'category-budget', category: 'Food & drink', limit: 620_000 })
  add({ type: 'category-budget', category: 'Transport', limit: 310_000 })
  add({ type: 'category-budget', category: 'Shopping', limit: 450_000 })
  add({ type: 'cycle', name: 'Monthly plan', startDate: `${date.slice(0, 7)}-01`, endDate: endOfMonth(date), dailyBudget: 120_000, limit: 3_600_000 })
  add({ type: 'reminder', date: shiftDate(date, 2), text: 'Check in with Riya about tickets', debtId: lent })
  add({ type: 'expense', accountId: bank, amount: 26_000, category: 'Transport', date, note: 'Morning commute', method: 'upi', source: 'daily' })
  add({ type: 'expense', accountId: bank, amount: 18_000, category: 'Food & drink', date, note: 'Coffee & breakfast', method: 'upi', source: 'daily' })
  return state
}

function endOfMonth(date: string): string {
  const [year, month] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}
