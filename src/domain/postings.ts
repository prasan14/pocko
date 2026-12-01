import type { Account, Transaction } from './types'

export interface Posting { ledgerAccount: string; paise: number }

export function openingPostings(account: Account): Posting[] {
  return account.openingBalance === 0 ? [] : [
    { ledgerAccount: account.id, paise: account.openingBalance },
    { ledgerAccount: 'equity:opening', paise: -account.openingBalance },
  ]
}

export function transactionPostings(transaction: Transaction, original?: Transaction): Posting[] {
  const { amount: value, accountId, toAccountId, kind, debtId, category } = transaction
  if (kind === 'reversal' && original) {
    return transactionPostings(original).map(entry => ({ ...entry, paise: -entry.paise }))
  }
  if (kind === 'refund' && original) {
    return transactionPostings({ ...original, amount: value }).map(entry => ({ ...entry, paise: -entry.paise }))
  }
  if (!accountId) throw new Error('This entry needs an account.')
  const expenseAccount = `expense:${category ?? 'Other'}`
  const debtAccount = `debt:${debtId ?? ''}`
  switch (kind) {
    case 'expense': return [{ ledgerAccount: accountId, paise: -value }, { ledgerAccount: expenseAccount, paise: value }]
    case 'income': return [{ ledgerAccount: accountId, paise: value }, { ledgerAccount: 'income', paise: -value }]
    case 'transfer':
    case 'card-payment':
      if (!toAccountId) throw new Error('Select a destination account.')
      return [{ ledgerAccount: accountId, paise: -value }, { ledgerAccount: toAccountId, paise: value }]
    case 'lend':
    case 'repay': return [{ ledgerAccount: accountId, paise: -value }, { ledgerAccount: debtAccount, paise: value }]
    case 'borrow':
    case 'collect': return [{ ledgerAccount: accountId, paise: value }, { ledgerAccount: debtAccount, paise: -value }]
    case 'adjustment': return [{ ledgerAccount: accountId, paise: value }, { ledgerAccount: 'equity:adjustment', paise: -value }]
    default: throw new Error('Choose an original entry.')
  }
}
