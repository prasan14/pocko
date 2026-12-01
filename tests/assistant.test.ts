import { describe, expect, it } from 'vitest'
import { emptyState } from '../src/domain/finance'
import { askMilo } from '../src/support/assistant'

const summary = { leftToday: '₹760', flex: '₹228', savings: '₹532', liquidity: '₹4,000', owed: 'Others owe you ₹570.' }

describe('Milo’s rule-based assistant', () => {
  it('returns a draft without inventing an account', () => {
    expect(askMilo('I spent ₹120.50 on lunch via UPI', summary, emptyState()).draft)
      .toEqual({ type: 'expense', amount: '120.50', note: 'lunch', category: 'Food & drink', method: 'upi' })
  })

  it('reads summaries without treating a question as a financial write', () => {
    expect(askMilo('What’s left today?', summary, emptyState())).toEqual({ text: expect.stringContaining('₹760'), link: 'plan' })
    expect(askMilo('Who owes me?', summary, emptyState())).toEqual({ text: summary.owed, link: 'owed' })
    expect(askMilo('log expense ₹0', summary, emptyState()).draft).toBeUndefined()
  })
})
