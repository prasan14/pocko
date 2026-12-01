import type { Category, PaymentMethod, State } from '../domain/types'
import { parseMoney } from '../domain/money'

export type MoneyDraft = {
  type: 'expense' | 'income'
  amount: string
  note: string
  category?: Category
  method?: PaymentMethod
}

export type MiloAnswer = { text: string; draft?: MoneyDraft; link?: 'plan' | 'owed' | 'grow' }
type Summary = { leftToday: string; flex: string; savings: string; liquidity: string; owed: string }

const categoryPatterns: [RegExp, Category][] = [
  [/\b(tea|coffee|lunch|food|breakfast|dinner|café|cafe|grocer(?:y|ies)|snack|pizza|chai)\b/i, 'Food & drink'],
  [/\b(bus|train|cab|uber|auto|fuel|petrol|parking|metro)\b/i, 'Transport'],
  [/\b(bill|electricity|rent|broadband|internet)\b/i, 'Bills'],
  [/\b(medicine|pharmacy|health|doctor)\b/i, 'Health'],
  [/\b(movie|game|concert|ticket|cinema)\b/i, 'Entertainment'],
  [/\b(shopping|clothes|shoes|shirt)\b/i, 'Shopping'],
]

export function askMilo(input: string, summary: Summary, state: State): MiloAnswer {
  const message = input.trim().replace(/\s+/g, ' ')
  const match = message.match(/^(?:(?:i\s+)?(spent|paid|received|earned)|(?:add|log|record)\s+(?:an?\s+)?(expense|income))\s*(?:₹|inr\s*|rs\.?\s*)?\s*([\d,]+(?:\.\d{1,2})?)(?=\s|$)\s*(?:(?:on|for|from)\s+)?(.*)$/i)
  if (match) {
    const [, verb, noun, rawAmount, description] = match
    const amount = rawAmount.replaceAll(',', '')
    try {
      if (parseMoney(rawAmount) <= 0) throw new Error('Amount must be positive.')
    } catch {
      return { text: 'Enter a positive amount in rupees, with up to two decimal places.' }
    }
    const type = /received|earned|income/i.test(verb ?? noun) ? 'income' : 'expense'
    const method = description.match(/\b(?:via|using|by|with)\s+(upi|cash|card|bank)\s*[.!?]?$/i)?.[1]?.toLowerCase() as PaymentMethod | undefined
    const note = description.replace(/\s*\b(?:via|using|by|with)\s+(upi|cash|card|bank)\s*[.!?]?$/i, '').trim().slice(0, 180)
    const category = categoryPatterns.find(([pattern]) => pattern.test(note))?.[1] ?? 'Other'
    return {
      text: 'I prepared a draft. Choose the actual account and confirm the details to save it.',
      draft: { type, amount, note, ...(type === 'expense' ? { category, method } : {}) },
    }
  }
  if (/owe|owed|loan|lent|borrow/i.test(message)) return { text: summary.owed, link: 'owed' }
  if (/flex/i.test(message)) return { text: `Your Flex Wallet has ${summary.flex} earmarked for flexible spending.`, link: 'plan' }
  if (/goal/i.test(message)) {
    const count = state.goals.filter((goal) => goal.saved < goal.target).length
    return { text: count ? `You have ${count} active savings goal${count === 1 ? '' : 's'}.` : 'You can set a savings target in Grow.', link: 'grow' }
  }
  if (/saving|protected/i.test(message)) return { text: `You have ${summary.savings} in protected savings.`, link: 'grow' }
  if (/review|split/i.test(message)) return { text: 'Daily review splits your unused funded allowance using the percentages in your plan. You can check the amounts before confirming.', link: 'plan' }
  if (/cash|liquid|account|balance/i.test(message)) return { text: `Your current bank and cash balance is ${summary.liquidity}.` }
  if (/today|left|budget|remaining|safe to spend/i.test(message)) return { text: `Available to spend today from your funded allowance: ${summary.leftToday}.`, link: 'plan' }
  return { text: 'Try “I spent ₹120 on lunch via UPI”, “What’s left today?”, “How much did I save?” or “Who owes me?”' }
}
