import { transactionPostings } from './postings'
import { categories } from './types'
import type { AllocationBucket, Category, State, Transaction } from './types'

export const emptyState = (): State => ({
  profile: null, accounts: [], transactions: [], allocations: [], reviews: [], debts: [], goals: [],
  categoryBudgets: [], cycles: [], reminders: [], reconciliations: [],
})

const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })

export function todayDate(now = new Date()): string { return calendar.format(now) }

export function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function bucketBalance(state: State, bucket: AllocationBucket, goalId?: string): number {
  return state.allocations.reduce((total, row) => total + (row.bucket === bucket && (!goalId || row.goalId === goalId) ? row.delta : 0), 0)
}

export function cashBalance(state: State): number {
  return state.accounts.reduce((total, entry) => total + (entry.kind === 'credit' ? 0 : entry.balance), 0)
}

export function availableLiquidity(state: State): number {
  const outstandingCredit = state.accounts.reduce((total, entry) => total + (entry.kind === 'credit' ? Math.min(0, entry.balance) : 0), 0)
  return cashBalance(state) + outstandingCredit - bucketBalance(state, 'savings') - bucketBalance(state, 'flex') - bucketBalance(state, 'goal')
}

function dayEndLiquidity(state: State, date: string, byId: ReadonlyMap<string, Transaction>): number {
  const laterPostings = new Map<string, number>()
  for (const row of state.transactions) {
    if (row.date <= date) continue
    const original = row.referenceId ? byId.get(row.referenceId) : undefined
    for (const { ledgerAccount, paise } of transactionPostings(row, original)) {
      laterPostings.set(ledgerAccount, (laterPostings.get(ledgerAccount) ?? 0) + paise)
    }
  }
  const onHand = state.accounts.reduce((total, account) => {
    const laterOpening = account.openingDate && account.openingDate > date ? account.openingBalance : 0
    const balance = account.balance - laterOpening - (laterPostings.get(account.id) ?? 0)
    return total + (account.kind === 'credit' ? Math.min(0, balance) : balance)
  }, 0)
  const reserved = state.allocations.reduce((total, row) => total + (row.date <= date ? row.delta : 0), 0)
  return onHand - reserved
}

interface SpendingEffect { amount: number; category: Category; source: 'daily' | 'flex' }

function expenseEffect(row: Transaction, byId: ReadonlyMap<string, Transaction>): SpendingEffect | undefined {
  const original = row.referenceId ? byId.get(row.referenceId) : undefined
  if (row.kind === 'expense' && row.category) return { amount: row.amount, category: row.category, source: row.source ?? 'daily' }
  if ((row.kind === 'refund' || row.kind === 'reversal') && original?.kind === 'expense' && original.category) {
    return { amount: -row.amount, category: original.category, source: original.source ?? 'daily' }
  }
}

export function selectToday(state: State, date = todayDate()) {
  const byId = new Map(state.transactions.map(row => [row.id, row]))
  const spentByDay = new Map<string, number>()
  for (const row of state.transactions) {
    const effect = expenseEffect(row, byId)
    if (effect?.source === 'daily') spentByDay.set(row.date, (spentByDay.get(row.date) ?? 0) + effect.amount)
  }
  const cycle = state.cycles.find(row => row.startDate <= date && date <= row.endDate)
  let limit = cycle?.dailyBudget ?? state.profile?.dailyBudget ?? 0
  if (cycle) {
    let used = state.reviews.reduce((total, row) => row.date >= cycle.startDate && row.date < date ? total + row.savings + row.flex : total, 0)
    for (const [day, spend] of spentByDay) if (day >= cycle.startDate && day < date) used += Math.max(0, spend)
    limit = Math.min(limit, Math.max(0, cycle.limit - used))
  }
  const savings = bucketBalance(state, 'savings')
  const flex = bucketBalance(state, 'flex')
  const available = availableLiquidity(state)
  const spent = Math.max(0, spentByDay.get(date) ?? 0)
  const review = state.reviews.find(entry => entry.date === date)
  const funded = review?.funded ?? Math.max(0, Math.min(limit, spent + Math.min(available, dayEndLiquidity(state, date, byId))))
  const remaining = review ? 0 : Math.max(0, funded - spent)
  const overspent = Math.max(0, spent - funded)
  const projectedSavings = Math.floor(remaining * (state.profile?.savingsPercent ?? 70) / 100)
  return {
    date, limit, funded, spent, remaining, overspent, availableLiquidity: Math.max(0, available), savings, flex, review,
    projectedSavings, projectedFlex: remaining - projectedSavings, recoveryAvailable: Math.min(flex, overspent), cycle,
  }
}

export function selectAnalytics(state: State, start = todayDate().slice(0, 8) + '01', end = todayDate()) {
  const byId = new Map(state.transactions.map(row => [row.id, row]))
  const totals = new Map<Category, number>(categories.map(category => [category, 0]))
  const days = new Map<string, { date: string; income: number; spending: number }>()
  for (const row of state.transactions) {
    if (row.date < start || row.date > end) continue
    const day = days.get(row.date) ?? { date: row.date, income: 0, spending: 0 }
    if (row.kind === 'income') day.income += row.amount
    if (row.kind === 'reversal' && row.referenceId && byId.get(row.referenceId)?.kind === 'income') day.income -= row.amount
    const effect = expenseEffect(row, byId)
    if (effect) {
      day.spending += effect.amount
      totals.set(effect.category, (totals.get(effect.category) ?? 0) + effect.amount)
    }
    days.set(row.date, day)
  }
  const daily = [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
  return {
    daily, income: daily.reduce((total, day) => total + day.income, 0), spending: daily.reduce((total, day) => total + day.spending, 0),
    categories: [...totals].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
  }
}

export function stats(state: State, date = todayDate()) {
  const recorded = state.transactions.filter(row => row.kind === 'expense').length
  const fundedGoals = state.goals.filter(goal => goal.saved >= goal.target).length
  const xp = 10 * state.reviews.length + 5 * recorded + 50 * fundedGoals
  const reviewedDays = new Set(state.reviews.map(row => row.date))
  let day = reviewedDays.has(date) ? date : shiftDate(date, -1)
  let streak = 0
  while (reviewedDays.has(day)) {
    streak++
    day = shiftDate(day, -1)
  }
  const achievements = [
    { id: 'first-step', title: 'First step', description: 'Log your first expense', earned: recorded > 0 },
    { id: 'daily-check-in', title: 'Daily check-in', description: 'Complete your first review', earned: state.reviews.length > 0 },
    { id: 'on-a-roll', title: 'On a roll', description: 'Review three days in a row', earned: [...reviewedDays].some(date => [1, 2].every(days => reviewedDays.has(shiftDate(date, -days)))) },
    { id: 'goal-getter', title: 'Goal getter', description: 'Fully fund a goal', earned: fundedGoals > 0 },
  ]
  return { xp, level: Math.floor(xp / 100) + 1, nextLevelXP: (Math.floor(xp / 100) + 1) * 100, streak, achievements }
}
