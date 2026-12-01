import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  ChevronRight,
  CreditCard,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import type { Category, State, Transaction, TransactionKind } from '../domain/types'
import { categoryIcon } from './components'
import { displayDate, money } from './form-utils'

export const transactionNames: Record<TransactionKind, string> = {
  expense: 'Expense',
  income: 'Income',
  transfer: 'Transfer',
  'card-payment': 'Card payment',
  lend: 'Lent money',
  borrow: 'Borrowed money',
  collect: 'Lending repayment',
  repay: 'Loan repayment',
  refund: 'Refund',
  reversal: 'Reversal',
  adjustment: 'Balance adjustment',
}

export function displayTransactionName(transaction: Transaction) {
  const expenseCategory = transaction.kind === 'expense' ? transaction.category : undefined
  return transaction.note?.trim() || expenseCategory || transactionNames[transaction.kind]
}

const transactionIcons: Partial<Record<TransactionKind, LucideIcon>> = {
  income: ArrowDownLeft,
  transfer: ArrowLeftRight,
  'card-payment': CreditCard,
  refund: Undo2,
  reversal: Undo2,
  lend: ArrowUpRight,
  repay: ArrowUpRight,
}

const transactionSigns: Partial<Record<TransactionKind, '+' | '−'>> = {
  expense: '−',
  lend: '−',
  repay: '−',
  income: '+',
  collect: '+',
  borrow: '+',
  refund: '+',
}

const categoryTiles: Partial<Record<Category, 'peach' | 'lavender'>> = {
  'Food & drink': 'peach',
  Transport: 'lavender',
}

export function TransactionRows({
  transactions,
  accounts,
  onSelect,
}: {
  transactions: Transaction[]
  accounts: State['accounts']
  onSelect?: (transaction: Transaction) => void
}) {
  return (
    <ul className="activity-list">
      {transactions.map((item) => {
        const expenseCategory = item.kind === 'expense' ? item.category : undefined
        const Icon =
          item.kind === 'expense'
            ? categoryIcon(expenseCategory)
            : (transactionIcons[item.kind] ?? Banknote)
        const sign = transactionSigns[item.kind]
        const tile =
          (expenseCategory && categoryTiles[expenseCategory]) ?? (sign === '+' ? 'mint' : 'mist')
        const account = accounts.find((account) => account.id === item.accountId)?.name
        const className = `transaction-row${onSelect ? ' transaction-clickable' : ''}`
        const content = (
          <>
            <span className={`icon-tile tile-${tile}`}>
              <Icon size={18} strokeWidth={1.8} />
            </span>
            <span className="transaction-copy">
              <strong>{displayTransactionName(item)}</strong>
              <small>
                {[expenseCategory ?? transactionNames[item.kind], account].filter(Boolean).join(' · ')}
              </small>
            </span>
            <span className="transaction-amount">
              <strong className={sign === '+' ? 'positive' : ''}>
                {sign}
                {money(item.amount, true)}
              </strong>
              <small>{displayDate(item.date)}</small>
            </span>
            {onSelect && <ChevronRight className="transaction-arrow" size={16} />}
          </>
        )
        return (
          <li key={item.id}>
            {onSelect ? (
              <button className={className} type="button" onClick={() => onSelect(item)}>
                {content}
              </button>
            ) : (
              <div className={className}>{content}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function sortTransactions(transactions: Transaction[]) {
  return [...transactions].sort((first, second) => second.date.localeCompare(first.date))
}
