export const categories = ['Food & drink', 'Transport', 'Shopping', 'Bills', 'Health', 'Entertainment', 'Other'] as const
export type Category = typeof categories[number]
export type PaymentMethod = 'upi' | 'cash' | 'card' | 'bank' | 'other'
export type AccountKind = 'bank' | 'cash' | 'credit'
export type TransactionKind = 'expense' | 'income' | 'transfer' | 'card-payment' | 'lend' | 'borrow' | 'collect' | 'repay' | 'refund' | 'reversal' | 'adjustment'
export type SpendingSource = 'daily' | 'flex'
export type DebtDirection = 'lent' | 'borrowed'
export type AllocationBucket = 'savings' | 'flex' | 'goal'
export type AllocationReason = 'review' | 'recovery' | 'expense' | 'refund' | 'reversal' | 'contribution' | 'release'

export interface Profile { name: string; dailyBudget: number; savingsPercent: number; reminders: boolean }
export interface Account { id: string; name: string; kind: AccountKind; balance: number; openingBalance: number; openingDate?: string }
export interface Transaction {
  id: string; kind: TransactionKind; amount: number; date: string; note: string
  accountId?: string; toAccountId?: string; category?: Category; method?: PaymentMethod
  debtId?: string; referenceId?: string; source?: SpendingSource
}
export interface Allocation {
  id: string; date: string; bucket: AllocationBucket; delta: number; reason: AllocationReason
  goalId?: string; referenceId?: string
}
export interface Review { date: string; spent: number; funded: number; savings: number; flex: number; shortfall: number; recovery: number }
export interface Debt { id: string; person: string; direction: DebtDirection; amount: number; remaining: number; date: string; dueDate?: string; note: string }
export interface Goal { id: string; name: string; target: number; saved: number; dueDate?: string }
export interface CategoryBudget { category: Category; limit: number }
export interface BudgetCycle { id: string; name: string; startDate: string; endDate: string; dailyBudget: number; limit: number }
export interface Reminder { id: string; date: string; text: string; debtId?: string; completed: boolean }
export interface Reconciliation { id: string; accountId: string; date: string; actualBalance: number; previousBalance: number; note: string }
export interface State {
  profile: Profile | null; accounts: Account[]; transactions: Transaction[]; allocations: Allocation[]; reviews: Review[]
  debts: Debt[]; goals: Goal[]; categoryBudgets: CategoryBudget[]; cycles: BudgetCycle[]; reminders: Reminder[]; reconciliations: Reconciliation[]
}

type Base = { id: string }
type Dated = Base & { date: string; note?: string }
export type Command =
  | (Base & { type: 'profile'; name: string; dailyBudget: number; savingsPercent: number; reminders: boolean })
  | (Base & { type: 'account'; name: string; kind: AccountKind; openingBalance: number; date: string })
  | (Dated & { type: 'expense'; amount: number; accountId: string; category: Category; method: PaymentMethod; source: SpendingSource })
  | (Dated & { type: 'income'; amount: number; accountId: string })
  | (Dated & { type: 'transfer' | 'card-payment'; amount: number; accountId: string; toAccountId: string })
  | (Dated & { type: 'review'; recovery?: number })
  | (Dated & { type: 'debt'; amount: number; accountId: string; direction: DebtDirection; person: string; dueDate?: string })
  | (Dated & { type: 'settle'; amount: number; accountId: string; debtId: string })
  | (Dated & { type: 'refund'; amount: number; referenceId: string })
  | (Dated & { type: 'reverse'; referenceId: string })
  | (Dated & { type: 'reconcile'; accountId: string; actualBalance: number })
  | (Base & { type: 'category-budget'; category: Category; limit: number })
  | (Base & { type: 'cycle'; name: string; startDate: string; endDate: string; dailyBudget: number; limit: number })
  | (Base & { type: 'goal'; name: string; target: number; dueDate?: string })
  | (Dated & { type: 'contribute'; goalId: string; amount: number; from: 'savings' | 'flex' | 'unallocated' })
  | (Dated & { type: 'release'; amount: number; from: 'savings' | 'flex' })
  | (Base & { type: 'reminder'; date: string; text: string; debtId?: string })
  | (Base & { type: 'complete-reminder'; reminderId: string })

export type CommandInput = Command extends infer Variant ? Variant extends Base ? Omit<Variant, 'id'> : never : never
export type QueueableExpense = Extract<Command, { type: 'expense' }>
export type Mode = 'demo' | 'supabase'
