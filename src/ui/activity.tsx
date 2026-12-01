import { useState } from 'react'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  CreditCard,
  ListFilter,
  Plus,
  Search,
  Users,
  Wallet,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { todayDate } from '../domain/finance'
import {
  categories,
  type Account,
  type AccountKind,
  type Category,
  type Debt,
  type DebtDirection,
  type PaymentMethod,
  type SpendingSource,
  type State,
  type Transaction,
} from '../domain/types'
import {
  accountIcon,
  AsyncForm,
  Button,
  EmptyState,
  Field,
  MoneyField,
  PageTitle,
  SectionTitle,
  Sheet,
} from './components'
import {
  displayTransactionName,
  sortTransactions,
  TransactionRows,
  transactionNames,
} from './activity-bits'
import {
  accountNames,
  amountInput,
  displayDate,
  formAmount,
  formText,
  money,
  type SubmitCommand,
} from './form-utils'

export type QuickType = 'expense' | 'income' | 'transfer' | 'card-payment'
export interface QuickAddInitial {
  type?: QuickType
  amount?: number
  note?: string
  category?: Category
  method?: PaymentMethod
  accountId?: string
  toAccountId?: string
}

export function QuickAddSheet({
  state,
  submit,
  onClose,
  initial,
}: {
  state: State
  submit: SubmitCommand
  onClose: () => void
  initial?: QuickAddInitial
}) {
  const [type, setType] = useState<QuickType>(initial?.type ?? 'expense')
  const [accountId, setAccountId] = useState(initial?.accountId ?? '')
  const [source, setSource] = useState<SpendingSource>('daily')
  const allAccounts = state.accounts
  const selected = allAccounts.find((account) => account.id === accountId)
  const fromAccounts = allAccounts.filter((account) => type === 'expense' || account.kind !== 'credit')
  const toAccounts = allAccounts.filter((account) =>
    type === 'card-payment'
      ? account.kind === 'credit' && account.balance < 0
      : account.kind !== 'credit' && account.id !== accountId,
  )
  const hasDestination = type === 'transfer' || type === 'card-payment'
  const canPost =
    fromAccounts.length > 0 &&
    (type !== 'transfer' || fromAccounts.length > 1) &&
    (type !== 'card-payment' || toAccounts.length > 0)
  const paymentMethod =
    selected?.kind === 'credit'
      ? initial?.method === 'upi'
        ? 'upi'
        : 'card'
      : selected?.kind === 'cash'
        ? 'cash'
        : initial?.method === 'cash'
          ? 'upi'
          : (initial?.method ?? 'upi')
  const kinds = [
    { value: 'expense', name: 'Expense', Icon: ArrowUpRight },
    { value: 'income', name: 'Income', Icon: ArrowDownLeft },
    { value: 'transfer', name: 'Transfer', Icon: ArrowLeftRight },
    { value: 'card-payment', name: 'Card payment', Icon: CreditCard },
  ] as const
  const date = todayDate()

  return (
    <Sheet title="Quick add" description="Record a transaction in your ledger." onClose={onClose}>
      <div className="segment quick-types" aria-label="Transaction type">
        {kinds.map(({ value, name, Icon }) => (
          <button
            type="button"
            key={value}
            aria-pressed={type === value}
            onClick={() => {
              setType(value)
              setAccountId('')
              setSource('daily')
            }}
          >
            <Icon size={17} />
            {name}
          </button>
        ))}
      </div>
      {!canPost ? (
        <EmptyState
          title={type === 'card-payment' ? 'No cards to repay' : 'Add an account to continue'}
          description={
            type === 'card-payment'
              ? 'You’ll need a payment account and a credit card with a balance due.'
              : type === 'transfer'
                ? 'You’ll need two accounts for a transfer.'
                : 'Track a bank account or your cash before posting.'
          }
          action={<Button onClick={onClose}>Done</Button>}
        />
      ) : (
        <AsyncForm
          key={type}
          submitLabel={
            {
              expense: 'Save expense',
              income: 'Save income',
              transfer: 'Save transfer',
              'card-payment': 'Save card payment',
            }[type]
          }
          onSuccess={onClose}
          onSubmit={async (data) => {
            const base = {
              amount: formAmount(data),
              accountId: formText(data, 'accountId'),
              date: formText(data, 'date'),
              note: formText(data, 'note'),
            }
            if (type === 'expense')
              await submit({
                ...base,
                type,
                method: (selected?.kind === 'cash' ? 'cash' : formText(data, 'method')) as PaymentMethod,
                category: formText(data, 'category') as Category,
                source,
              })
            else if (type === 'income') await submit({ ...base, type })
            else await submit({ ...base, type, toAccountId: formText(data, 'toAccountId') })
          }}
        >
          <MoneyField defaultValue={initial?.amount == null ? undefined : amountInput(initial.amount)} />
          {type === 'expense' && (
            <div className="form-grid">
              <Field label="Category">
                <select name="category" defaultValue={initial?.category ?? 'Other'}>
                  {categories.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </Field>
              <Field label="Use">
                <select
                  name="source"
                  value={source}
                  onChange={(event) => setSource(event.target.value as SpendingSource)}
                >
                  <option value="daily">Daily allowance</option>
                  <option value="flex">Flex Wallet</option>
                </select>
              </Field>
            </div>
          )}
          <div className={hasDestination || type === 'expense' ? 'form-grid' : undefined}>
            <Field label={type === 'income' ? 'Deposit into' : 'From account'}>
              <select
                name="accountId"
                required
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
              >
                <option value="">Select account</option>
                {fromAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </Field>
            {hasDestination && (
              <Field label={type === 'card-payment' ? 'Which card' : 'To account'}>
                <select name="toAccountId" required defaultValue={initial?.toAccountId ?? ''}>
                  <option value="">Select account</option>
                  {toAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {type === 'expense' && (
              <Field label="Payment method">
                <select
                  name="method"
                  key={selected?.kind ?? 'none'}
                  defaultValue={paymentMethod}
                  disabled={selected?.kind === 'cash'}
                >
                  {selected?.kind === 'cash' ? (
                    <option value="cash">Cash</option>
                  ) : (
                    <>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                      {selected?.kind !== 'credit' && <option value="bank">Bank transfer</option>}
                      <option value="other">Other</option>
                    </>
                  )}
                </select>
              </Field>
            )}
          </div>
          {type === 'expense' && (
            <p className="form-hint">Choose the account the payment came from, including for UPI.</p>
          )}
          <div className="form-grid">
            <Field label="Date">
              <input name="date" type="date" max={date} required defaultValue={date} />
            </Field>
            <Field label="Note (optional)">
              <input
                name="note"
                maxLength={200}
                autoComplete="off"
                placeholder="e.g. Lunch"
                defaultValue={initial?.note}
              />
            </Field>
          </div>
        </AsyncForm>
      )}
    </Sheet>
  )
}

export function ActivityPage({
  state,
  submit,
  onQuickAdd,
}: {
  state: State
  submit: SubmitCommand
  onQuickAdd?: (initial?: QuickAddInitial) => void
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const tab =
    searchParams.get('tab') === 'accounts'
      ? 'accounts'
      : searchParams.get('tab') === 'owed'
        ? 'owed'
        : 'history'
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [open, setOpen] = useState<'account' | 'debt' | 'expense' | null>(null)
  const [detail, setDetail] = useState<Transaction>()
  const [debt, setDebt] = useState<Debt>()
  const [reconcile, setReconcile] = useState<Account>()
  const [card, setCard] = useState<Account>()
  const debtTotal = (direction: DebtDirection) =>
    state.debts
      .filter((item) => item.direction === direction)
      .reduce((sum, item) => sum + item.remaining, 0)
  const matching = sortTransactions(state.transactions).filter(
    (item) =>
      (filter === 'all' || item.kind === filter) &&
      (!search.trim() ||
        `${item.note} ${item.category ?? ''} ${transactionNames[item.kind]} ${state.accounts.find((account) => account.id === item.accountId)?.name ?? ''}`
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase())),
  )
  const currentTransaction = detail
    ? state.transactions.find((item) => item.id === detail.id)
    : undefined

  return (
    <>
      <PageTitle
        title="Activity"
        description="See where your money has moved."
        actions={
          <Button onClick={() => (onQuickAdd ? onQuickAdd() : setOpen('expense'))}>
            <Plus size={18} /> Add transaction
          </Button>
        }
      />
      <div className="segment page-segment" aria-label="Activity views">
        {[
          { key: 'history', label: 'History', Icon: ListFilter },
          { key: 'accounts', label: 'Accounts & cards', Icon: Wallet },
          { key: 'owed', label: 'Money owed', Icon: Users },
        ].map(({ key, label, Icon }) => (
          <button
            type="button"
            key={key}
            aria-pressed={tab === key}
            onClick={() => setSearchParams(key === 'history' ? {} : { tab: key })}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </div>
      {tab === 'history' && (
        <section className="panel content-panel">
          <SectionTitle
            title="Transactions"
            actions={
              <span className="subtle-count">
                {matching.length} {matching.length === 1 ? 'entry' : 'entries'}
              </span>
            }
          />
          <div className="activity-filters">
            <label className="search-control">
              <Search size={17} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search transactions"
                aria-label="Search transactions"
              />
            </label>
            <label className="filter-control">
              <ListFilter size={16} />
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                aria-label="Filter by transaction type"
              >
                <option value="all">All types</option>
                {Object.entries(transactionNames).map(([kind, name]) => (
                  <option key={kind} value={kind}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {matching.length ? (
            <TransactionRows transactions={matching} accounts={state.accounts} onSelect={setDetail} />
          ) : (
            <EmptyState
              icon={Search}
              title={state.transactions.length ? 'No matching transactions' : 'No transactions yet'}
              description={
                state.transactions.length
                  ? 'Try another search or filter.'
                  : 'Record an expense, income, or transfer with Quick add.'
              }
            />
          )}
        </section>
      )}
      {tab === 'accounts' && (
        <section className="panel content-panel">
          <SectionTitle
            title="Accounts and cards"
            description="Balances reflect the entries you’ve recorded."
            actions={
              <Button variant="secondary" onClick={() => setOpen('account')}>
                <Plus size={16} /> Add account
              </Button>
            }
          />
          {state.accounts.length ? (
            <div className="account-grid">
              {state.accounts.map((account) => {
                const Icon = accountIcon[account.kind]
                return (
                  <article className="account-card" key={account.id}>
                    <div className="account-top">
                      <span className="icon-tile tile-lavender">
                        <Icon size={19} />
                      </span>
                      <span>{accountNames[account.kind]}</span>
                    </div>
                    <h3>{account.name}</h3>
                    <p className="account-balance">
                      {money(
                        account.kind === 'credit' ? Math.abs(account.balance) : account.balance,
                        true,
                      )}
                    </p>
                    <p className="quiet-text">
                      {account.kind === 'credit'
                        ? account.balance > 0
                          ? 'Card credit'
                          : 'Balance owed'
                        : 'Ledger balance'}
                    </p>
                    <div className="card-actions">
                      {account.kind === 'credit' && account.balance < 0 && (
                        <Button variant="secondary" onClick={() => setCard(account)}>
                          Record payment
                        </Button>
                      )}
                      <Button variant="ghost" onClick={() => setReconcile(account)}>
                        Reconcile
                      </Button>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <EmptyState
              icon={Wallet}
              title="Add your first account"
              description="You can track bank accounts, cash, and credit cards."
            />
          )}
          {!!state.reconciliations.length && (
            <div className="section-inset">
              <SectionTitle title="Recent reconciliations" />
              <ul className="simple-list">
                {state.reconciliations.slice(0, 6).map((item) => (
                  <li key={item.id}>
                    <div>
                      <strong>
                        {state.accounts.find((account) => account.id === item.accountId)?.name ??
                          'Account'}
                      </strong>
                      <small>
                        {displayDate(item.date)}
                        {item.note ? ` · ${item.note}` : ''}
                      </small>
                    </div>
                    <span>
                      {money(item.previousBalance, true)} → {money(item.actualBalance, true)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      {tab === 'owed' && (
        <>
          <div className="two-col summary-grid">
            <div className="summary-card summary-mint">
              <ArrowDownLeft size={20} />
              <span>Owed to you</span>
              <strong>{money(debtTotal('lent'), true)}</strong>
              <small>Kept separate from available money</small>
            </div>
            <div className="summary-card summary-lavender">
              <ArrowUpRight size={20} />
              <span>You owe</span>
              <strong>{money(debtTotal('borrowed'), true)}</strong>
              <small>Outstanding repayments</small>
            </div>
          </div>
          <section className="panel content-panel">
            <SectionTitle
              title="Money owed"
              description="Track what you lent or borrowed and record partial repayments."
              actions={
                <Button variant="secondary" onClick={() => setOpen('debt')}>
                  <Plus size={16} /> Add a record
                </Button>
              }
            />
            {state.debts.length ? (
              <ul className="simple-list owed-list">
                {[...state.debts].reverse().map((item) => (
                  <li key={item.id}>
                    <span
                      className={`icon-tile ${item.direction === 'lent' ? 'tile-mint' : 'tile-lavender'}`}
                    >
                      {item.direction === 'lent' ? (
                        <ArrowDownLeft size={18} />
                      ) : (
                        <ArrowUpRight size={18} />
                      )}
                    </span>
                    <div>
                      <strong>{item.person}</strong>
                      <small>
                        {item.direction === 'lent' ? 'Lent' : 'Borrowed'} {money(item.amount)}
                        {item.dueDate && ` · Due ${displayDate(item.dueDate)}`}
                      </small>
                    </div>
                    <span className="owed-amount">
                      <strong>{money(item.remaining, true)}</strong>
                      <small>{item.remaining > 0 ? 'Remaining' : 'Settled'}</small>
                    </span>
                    <Button variant="secondary" onClick={() => setDebt(item)}>
                      {item.remaining > 0 ? 'Record repayment' : 'View'}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={Users}
                title="All clear"
                description="Loans and repayments between you and other people will appear here."
              />
            )}
          </section>
        </>
      )}
      {open === 'account' && <AccountSheet submit={submit} onClose={() => setOpen(null)} />}
      {open === 'debt' && <DebtSheet state={state} submit={submit} onClose={() => setOpen(null)} />}
      {open === 'expense' && (
        <QuickAddSheet state={state} submit={submit} onClose={() => setOpen(null)} />
      )}
      {card && (
        <QuickAddSheet
          state={state}
          submit={submit}
          onClose={() => setCard(undefined)}
          initial={{ type: 'card-payment', toAccountId: card.id }}
        />
      )}
      {reconcile && (
        <ReconcileSheet account={reconcile} submit={submit} onClose={() => setReconcile(undefined)} />
      )}
      {debt && (
        <DebtDetails
          debt={state.debts.find((item) => item.id === debt.id) ?? debt}
          state={state}
          submit={submit}
          onClose={() => setDebt(undefined)}
        />
      )}
      {currentTransaction && (
        <TransactionDetails
          transaction={currentTransaction}
          state={state}
          submit={submit}
          onClose={() => setDetail(undefined)}
        />
      )}
    </>
  )
}

export function AccountSheet({ submit, onClose }: { submit: SubmitCommand; onClose: () => void }) {
  const [kind, setKind] = useState<AccountKind>('bank')
  return (
    <Sheet
      title="Add an account"
      description="Start tracking from the current balance."
      onClose={onClose}
    >
      <AsyncForm
        submitLabel="Add account"
        onSuccess={onClose}
        onSubmit={async (data) => {
          const balance = formAmount(data, 'openingBalance', true)
          await submit({
            type: 'account',
            name: formText(data, 'name'),
            kind,
            openingBalance: kind === 'credit' ? -Math.abs(balance) : balance,
            date: todayDate(),
          })
        }}
      >
        <Field label="Name">
          <input name="name" placeholder="e.g. Main bank" maxLength={80} required />
        </Field>
        <Field label="Account type">
          <select value={kind} onChange={(event) => setKind(event.target.value as AccountKind)}>
            {Object.entries(accountNames).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <MoneyField
          name="openingBalance"
          label={kind === 'credit' ? 'Balance owed' : 'Opening balance'}
          defaultValue="0"
          signed={kind === 'bank'}
        />
      </AsyncForm>
    </Sheet>
  )
}

function ReconcileSheet({
  account,
  submit,
  onClose,
}: {
  account: Account
  submit: SubmitCommand
  onClose: () => void
}) {
  return (
    <Sheet
      title={`Reconcile ${account.name}`}
      description={`Recorded balance ${money(account.balance, true)}`}
      onClose={onClose}
    >
      <AsyncForm
        submitLabel="Save reconciliation"
        onSuccess={onClose}
        onSubmit={async (data) => {
          await submit({
            type: 'reconcile',
            date: todayDate(),
            accountId: account.id,
            actualBalance: formAmount(data, 'actualBalance', true),
            note: formText(data, 'note'),
          })
        }}
      >
        <MoneyField
          name="actualBalance"
          label="Actual balance"
          defaultValue={amountInput(account.balance)}
          signed
        />
        <Field
          label="Reason"
          help={
            account.kind === 'credit'
              ? 'Use a negative balance for an amount you owe.'
              : 'Pocko records the difference as a balance adjustment.'
          }
        >
          <input name="note" maxLength={200} placeholder="e.g. Checked bank statement" required />
        </Field>
      </AsyncForm>
    </Sheet>
  )
}

function DebtSheet({
  state,
  submit,
  onClose,
}: {
  state: State
  submit: SubmitCommand
  onClose: () => void
}) {
  const [kind, setKind] = useState<DebtDirection>('lent')
  const accounts = state.accounts.filter((account) => account.kind !== 'credit')
  return (
    <Sheet
      title="Add money owed"
      description="Keep a private record of money you lend or borrow."
      onClose={onClose}
    >
      <div className="segment" aria-label="Money owed type">
        <button type="button" aria-pressed={kind === 'lent'} onClick={() => setKind('lent')}>
          I lent money
        </button>
        <button type="button" aria-pressed={kind === 'borrowed'} onClick={() => setKind('borrowed')}>
          I borrowed money
        </button>
      </div>
      {accounts.length ? (
        <AsyncForm
          submitLabel="Save record"
          onSuccess={onClose}
          onSubmit={async (data) => {
            await submit({
              type: 'debt',
              amount: formAmount(data),
              accountId: formText(data, 'accountId'),
              date: formText(data, 'date'),
              note: formText(data, 'note'),
              person: formText(data, 'person'),
              dueDate: formText(data, 'dueDate') || undefined,
              direction: kind,
            })
          }}
        >
          <Field label="Person">
            <input name="person" required maxLength={80} placeholder="Who is it with?" />
          </Field>
          <MoneyField />
          <Field label={kind === 'lent' ? 'Paid from' : 'Received into'}>
            <select name="accountId" defaultValue="" required>
              <option value="">Choose an account</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="form-grid">
            <Field label="Date">
              <input name="date" type="date" required max={todayDate()} defaultValue={todayDate()} />
            </Field>
            <Field label="Due date (optional)">
              <input name="dueDate" type="date" />
            </Field>
          </div>
          <Field label="Note (optional)">
            <input name="note" maxLength={200} placeholder="Add a note" />
          </Field>
        </AsyncForm>
      ) : (
        <EmptyState
          icon={Wallet}
          title="You’ll need an account"
          description="Add a bank or cash account to record money owed."
        />
      )}
    </Sheet>
  )
}

function DebtDetails({
  debt,
  state,
  submit,
  onClose,
}: {
  debt: Debt
  state: State
  submit: SubmitCommand
  onClose: () => void
}) {
  const [mode, setMode] = useState<'payment' | 'reminder'>('payment')
  const accounts = state.accounts.filter((account) => account.kind !== 'credit')
  return (
    <Sheet
      title={debt.person}
      description={`${debt.direction === 'lent' ? 'Owed to you' : 'You owe'} · ${money(debt.remaining, true)} remaining`}
      onClose={onClose}
    >
      {debt.note && <p className="sheet-copy">{debt.note}</p>}
      {debt.remaining > 0 ? (
        <>
          <div className="segment">
            <button type="button" aria-pressed={mode === 'payment'} onClick={() => setMode('payment')}>
              Repayment
            </button>
            <button type="button" aria-pressed={mode === 'reminder'} onClick={() => setMode('reminder')}>
              Private reminder
            </button>
          </div>
          {mode === 'payment' ? (
            <AsyncForm
              key="payment"
              submitLabel="Save repayment"
              onSuccess={onClose}
              onSubmit={async (data) => {
                await submit({
                  type: 'settle',
                  amount: formAmount(data),
                  accountId: formText(data, 'accountId'),
                  debtId: debt.id,
                  date: formText(data, 'date'),
                  note: formText(data, 'note'),
                })
              }}
            >
              <MoneyField />
              <Field label={debt.direction === 'lent' ? 'Received into' : 'Paid from'}>
                <select name="accountId" defaultValue="" required>
                  <option value="">Choose an account</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Date">
                <input name="date" type="date" max={todayDate()} defaultValue={todayDate()} required />
              </Field>
              <Field label="Note (optional)">
                <input name="note" maxLength={200} />
              </Field>
            </AsyncForm>
          ) : (
            <AsyncForm
              key="reminder"
              submitLabel="Save reminder"
              onSuccess={onClose}
              onSubmit={async (data) => {
                await submit({
                  type: 'reminder',
                  date: formText(data, 'date'),
                  text: formText(data, 'text'),
                  debtId: debt.id,
                })
              }}
            >
              <Field label="When">
                <input
                  name="date"
                  type="date"
                  min={todayDate()}
                  defaultValue={debt.dueDate && debt.dueDate >= todayDate() ? debt.dueDate : todayDate()}
                  required
                />
              </Field>
              <Field label="Reminder">
                <input
                  name="text"
                  maxLength={200}
                  defaultValue={`Check repayment with ${debt.person}`}
                  required
                />
              </Field>
            </AsyncForm>
          )}
        </>
      ) : (
        <EmptyState
          icon={Banknote}
          title="Settled in full"
          description={`Original amount ${money(debt.amount, true)}.`}
        />
      )}
    </Sheet>
  )
}

function TransactionDetails({
  transaction,
  state,
  submit,
  onClose,
}: {
  transaction: Transaction
  state: State
  submit: SubmitCommand
  onClose: () => void
}) {
  const [mode, setMode] = useState<'detail' | 'refund' | 'reverse'>('detail')
  const isReversed = state.transactions.some(
    (item) => item.kind === 'reversal' && item.referenceId === transaction.id,
  )
  const reversedIds = new Set(
    state.transactions.filter((item) => item.kind === 'reversal').map((item) => item.referenceId),
  )
  const refunded = state.transactions
    .filter(
      (item) =>
        item.kind === 'refund' && item.referenceId === transaction.id && !reversedIds.has(item.id),
    )
    .reduce((sum, item) => sum + item.amount, 0)
  const refundable = !isReversed && transaction.kind === 'expense' && transaction.amount > refunded
  const reversible =
    !isReversed &&
    ['expense', 'income', 'transfer', 'card-payment'].includes(transaction.kind) &&
    !refunded
  const from = state.accounts.find((account) => account.id === transaction.accountId)?.name
  const to = state.accounts.find((account) => account.id === transaction.toAccountId)?.name
  return (
    <Sheet
      title={displayTransactionName(transaction)}
      description={transactionNames[transaction.kind]}
      onClose={onClose}
    >
      <div className="transaction-detail">
        <strong>{money(transaction.amount, true)}</strong>
        <p>
          <CalendarDays size={16} />{' '}
          {displayDate(transaction.date, { day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
        {from && (
          <p>
            <Wallet size={16} /> {to ? `${from} → ${to}` : from}
          </p>
        )}
        {transaction.method && <p>{transaction.method === 'upi' ? 'UPI' : transaction.method}</p>}
        {isReversed && <small>Reversed</small>}
        {!!refunded && <small>{money(refunded, true)} refunded</small>}
      </div>
      {mode === 'detail' && (refundable || reversible) && (
        <div className="form-grid">
          {refundable && (
            <Button variant="secondary" onClick={() => setMode('refund')}>
              Record refund
            </Button>
          )}
          {reversible && (
            <Button variant="ghost" onClick={() => setMode('reverse')}>
              Reverse entry
            </Button>
          )}
        </div>
      )}
      {mode === 'refund' && (
        <AsyncForm
          submitLabel="Save refund"
          onSuccess={onClose}
          onSubmit={async (data) => {
            await submit({
              type: 'refund',
              amount: formAmount(data),
              date: formText(data, 'date'),
              note: formText(data, 'note'),
              referenceId: transaction.id,
            })
          }}
        >
          <MoneyField
            label={`Refund amount (up to ${money(transaction.amount - refunded)})`}
            defaultValue={amountInput(transaction.amount - refunded)}
          />
          <Field label="Date">
            <input
              name="date"
              type="date"
              min={transaction.date}
              max={todayDate()}
              defaultValue={todayDate()}
              required
            />
          </Field>
          <Field label="Note (optional)">
            <input name="note" maxLength={200} />
          </Field>
        </AsyncForm>
      )}
      {mode === 'reverse' && (
        <AsyncForm
          submitLabel="Confirm reversal"
          onSuccess={onClose}
          onSubmit={async (data) => {
            await submit({
              type: 'reverse',
              date: todayDate(),
              referenceId: transaction.id,
              note: formText(data, 'note'),
            })
          }}
        >
          <p className="sheet-copy">
            A reversal creates an offsetting ledger entry and keeps the original in history.
          </p>
          <Field label="Reason">
            <input name="note" maxLength={200} required />
          </Field>
        </AsyncForm>
      )}
    </Sheet>
  )
}
