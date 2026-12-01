import { describe, expect, it } from 'vitest'
import { applyCommand } from '../src/domain/commands'
import { availableLiquidity, bucketBalance, emptyState, selectAnalytics, selectToday, todayDate } from '../src/domain/finance'
import { formatMoney, parseMoney } from '../src/domain/money'
import { openingPostings, transactionPostings } from '../src/domain/postings'
import type { CommandInput, State } from '../src/domain/types'
import { seedDemo } from '../src/data/seed'

const date = '2026-12-01'

function ledger(opening = 500_000, dailyBudget = 120_000, savingsPercent = 70) {
  let state = emptyState()
  const submit = (input: CommandInput) => {
    const id = crypto.randomUUID()
    state = applyCommand(state, { ...input, id }, date)
    return id
  }
  submit({ type: 'profile', name: 'Mira', dailyBudget, savingsPercent, reminders: true })
  const bank = submit({ type: 'account', name: 'Bank', kind: 'bank', openingBalance: opening, date: '2026-11-30' })
  const card = submit({ type: 'account', name: 'Credit', kind: 'credit', openingBalance: 0, date: '2026-11-30' })
  const cash = submit({ type: 'account', name: 'Cash', kind: 'cash', openingBalance: 0, date: '2026-11-30' })
  const spend = (amount: number, options: Partial<{ accountId: string; date: string; source: 'daily' | 'flex'; method: 'upi' | 'cash' | 'card' }> = {}) => submit({
    type: 'expense', accountId: bank, amount, date, category: 'Food & drink', method: 'upi', source: 'daily', ...options,
  })
  return { submit, spend, bank, card, cash, state: () => state }
}

function assertBalanced(state: State) {
  const aggregate = new Map<string, number>()
  const entries = [
    ...state.accounts.map(openingPostings),
    ...state.transactions.map(transaction => transactionPostings(transaction, state.transactions.find(item => item.id === transaction.referenceId))),
  ]
  for (const entry of entries) {
    expect(entry.reduce((sum, posting) => sum + posting.paise, 0)).toBe(0)
    for (const posting of entry) aggregate.set(posting.ledgerAccount, (aggregate.get(posting.ledgerAccount) ?? 0) + posting.paise)
  }
  for (const account of state.accounts) expect(aggregate.get(account.id) ?? 0).toBe(account.balance)
}

describe('Pocko ledger', () => {
  it('uses integer paise, Indian currency formatting and the Kolkata day boundary', () => {
    expect(parseMoney('₹1,23,456.07')).toBe(12_345_607)
    expect(parseMoney('0.3')).toBe(30)
    expect(parseMoney('-5.12')).toBe(-512)
    expect(parseMoney('0.00')).toBe(0)
    expect(() => parseMoney('12.301')).toThrow()
    expect(() => parseMoney('1e4')).toThrow()
    expect(formatMoney(12_345_607)).toBe('₹1,23,456.07')
    expect(todayDate(new Date('2026-11-30T18:30:00Z'))).toBe(date)
  })

  it('moves just the unused funded daily allowance after the review', () => {
    const book = ledger()
    book.spend(44_000)
    expect(book.state().allocations).toHaveLength(0)
    expect(selectToday(book.state(), date)).toMatchObject({ funded: 120_000, spent: 44_000, remaining: 76_000, projectedSavings: 53_200, projectedFlex: 22_800 })
    book.submit({ type: 'review', date })
    expect(selectToday(book.state(), date)).toMatchObject({ remaining: 0, savings: 53_200, flex: 22_800 })
    expect(() => book.submit({ type: 'review', date })).toThrow('already')
  })

  it('caps daily funding by actual liquidity and sends odd remainder paise to Flex', () => {
    const book = ledger(50_001)
    book.spend(10_000)
    expect(selectToday(book.state(), date)).toMatchObject({ funded: 50_001, remaining: 40_001, projectedSavings: 28_000, projectedFlex: 12_001 })
    book.submit({ type: 'review', date })
    expect(availableLiquidity(book.state())).toBe(0)
    expect(() => book.spend(1)).toThrow('allocated')
    book.spend(1, { source: 'flex' })
    expect(bucketBalance(book.state(), 'flex')).toBe(12_000)
    assertBalanced(book.state())
  })

  it('limits a late review by both its closing cash and currently unallocated cash', () => {
    const book = ledger(3_000)
    book.submit({ type: 'account', name: 'New bank', openingBalance: 25_000, kind: 'bank', date })
    book.submit({ type: 'income', amount: 10_000, accountId: book.bank, date })
    expect(selectToday(book.state(), '2026-11-30').remaining).toBe(3_000)
    book.spend(12_000)
    expect(selectToday(book.state(), '2026-11-30').remaining).toBe(3_000)
    book.submit({ type: 'debt', amount: 1_000, accountId: book.bank, direction: 'lent', person: 'Lia', date })
    const newBank = book.state().accounts.find(row => row.name === 'New bank')!
    book.spend(24_500, { accountId: newBank.id })
    expect(selectToday(book.state(), '2026-11-30').remaining).toBe(500)
    book.submit({ type: 'review', date: '2026-11-30' })
    expect(bucketBalance(book.state(), 'savings')).toBe(350)
  })

  it('posts a late expense without spending or rewriting the funds locked by an approved review', () => {
    const book = ledger(140_000)
    book.spend(44_000)
    book.submit({ type: 'review', date })
    book.spend(15_000)
    expect(selectToday(book.state(), date)).toMatchObject({ spent: 59_000, remaining: 0, savings: 53_200, flex: 22_800, review: { spent: 44_000 } })
    expect(() => book.spend(5_001)).toThrow('allocated')
  })

  it('caps the last cycle day using earlier actual spend and splits, without applying the split to the cycle', () => {
    const book = ledger()
    book.submit({ type: 'cycle', name: 'Two days', startDate: '2026-11-30', endDate: date, dailyBudget: 120_000, limit: 140_000 })
    book.spend(40_000, { date: '2026-11-30' })
    book.submit({ type: 'review', date: '2026-11-30' })
    expect(selectToday(book.state(), date)).toMatchObject({ limit: 20_000, remaining: 20_000, projectedSavings: 14_000, projectedFlex: 6_000 })
  })

  it('pays a credit card without double counting the expense or reducing available liquidity twice', () => {
    const book = ledger()
    book.spend(32_000, { accountId: book.card, method: 'card' })
    const before = availableLiquidity(book.state())
    book.submit({ type: 'card-payment', date, amount: 20_000, accountId: book.bank, toAccountId: book.card })
    expect(availableLiquidity(book.state())).toBe(before)
    expect(selectToday(book.state(), date).spent).toBe(32_000)
    expect(selectAnalytics(book.state(), date, date).spending).toBe(32_000)
    expect(() => book.submit({ type: 'card-payment', date, amount: 12_001, accountId: book.bank, toAccountId: book.card })).toThrow('exceeds')
    expect(() => book.spend(100, { accountId: book.cash })).toThrow('UPI')
    assertBalanced(book.state())
  })

  it('identifies credit spending without cash backing as unfunded', () => {
    const book = ledger(0)
    book.spend(32_000, { accountId: book.card, method: 'card' })
    expect(selectToday(book.state(), date)).toMatchObject({ funded: 0, spent: 32_000, overspent: 32_000, remaining: 0 })
    book.submit({ type: 'review', date })
    expect(book.state().allocations).toHaveLength(0)
  })

  it('records a positive credit-card refund without creating new liquid Flex', () => {
    const book = ledger(20_000, 20_000, 0)
    book.submit({ type: 'review', date: '2026-11-30' })
    const expense = book.spend(20_000, { source: 'flex', method: 'card', accountId: book.card })
    book.submit({ type: 'card-payment', date, amount: 20_000, accountId: book.bank, toAccountId: book.card })
    book.submit({ type: 'refund', date, amount: 20_000, referenceId: expense })
    expect(book.state().accounts.find(row => row.id === book.card)?.balance).toBe(20_000)
    expect(bucketBalance(book.state(), 'flex')).toBe(0)
    assertBalanced(book.state())
  })

  it('requires approved recovery and preserves protected savings when spending exceeds the limit', () => {
    const book = ledger()
    book.submit({ type: 'review', date: '2026-11-30' })
    book.spend(127_000)
    expect(selectToday(book.state(), date)).toMatchObject({ overspent: 7_000, savings: 84_000, flex: 36_000 })
    expect(() => book.submit({ type: 'review', date, recovery: 8_000 })).toThrow('exceeds')
    book.submit({ type: 'review', date, recovery: 7_000 })
    expect(selectToday(book.state(), date)).toMatchObject({ savings: 84_000, flex: 29_000, review: { shortfall: 7_000, recovery: 7_000 } })
  })

  it('keeps receivables out of liquidity and treats partial debt settlements as principal', () => {
    const book = ledger()
    const loan = book.submit({ type: 'debt', date, amount: 90_000, accountId: book.bank, direction: 'lent', person: 'Nidhi' })
    expect(availableLiquidity(book.state())).toBe(410_000)
    book.submit({ type: 'settle', date, amount: 35_000, accountId: book.bank, debtId: loan })
    const borrowed = book.submit({ type: 'debt', date, amount: 10_000, accountId: book.bank, direction: 'borrowed', person: 'Arun' })
    book.submit({ type: 'settle', date, amount: 4_000, accountId: book.bank, debtId: borrowed })
    expect(book.state().debts.find(row => row.id === loan)?.remaining).toBe(55_000)
    expect(book.state().debts.find(row => row.id === borrowed)?.remaining).toBe(6_000)
    expect(availableLiquidity(book.state())).toBe(451_000)
    expect(selectAnalytics(book.state(), date, date)).toMatchObject({ spending: 0, income: 0 })
    expect(() => book.submit({ type: 'settle', date, amount: 55_001, accountId: book.bank, debtId: loan })).toThrow('exceeds')
    assertBalanced(book.state())
  })

  it('reverses original postings, caps partial refunds and treats reconciliation as an adjustment', () => {
    const book = ledger()
    const expense = book.spend(60_000)
    book.submit({ type: 'refund', date, amount: 15_000, referenceId: expense })
    expect(() => book.submit({ type: 'refund', date, amount: 45_001, referenceId: expense })).toThrow('refundable')
    expect(() => book.submit({ type: 'reverse', date, referenceId: expense })).toThrow('partially refunded')
    const other = book.spend(3_000)
    book.submit({ type: 'reverse', date, referenceId: other })
    expect(() => book.submit({ type: 'reverse', date, referenceId: other })).toThrow('already')
    book.submit({ type: 'reconcile', date, accountId: book.bank, actualBalance: 442_000 })
    expect(selectAnalytics(book.state(), date, date)).toMatchObject({ spending: 45_000, income: 0 })
    expect(book.state().reconciliations[0]).toMatchObject({ actualBalance: 442_000, previousBalance: 455_000 })
    assertBalanced(book.state())
  })

  it('seeds the explicit demo alone with correct illustrative figures', () => {
    const state = seedDemo(date)
    expect(state.profile?.name).toBe('Ananya')
    expect(selectToday(state, date)).toMatchObject({ spent: 44_000, remaining: 76_000, projectedSavings: 53_200, projectedFlex: 22_800 })
    expect(emptyState()).toMatchObject({ profile: null, transactions: [], accounts: [] })
    assertBalanced(state)
  })
})
