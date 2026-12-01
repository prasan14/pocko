import { useState, type ReactNode } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CircleCheck,
  Download,
  FileJson,
  LockKeyhole,
  LogOut,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
} from 'lucide-react'
import { selectAnalytics, shiftDate, todayDate } from '../domain/finance'
import type { State } from '../domain/types'
import {
  AsyncForm,
  Button,
  categoryIcon,
  EmptyState,
  Field,
  PageTitle,
  Progress,
  SectionTitle,
  Sheet,
} from './components'
import { displayDate, formText, money, type SubmitCommand } from './form-utils'
import { sortTransactions, transactionNames } from './activity-bits'
import { WeeklySpending } from './today'

export interface YouPageProps {
  state: State
  submit: SubmitCommand
  demo: boolean
  onSignOut: () => void | Promise<void>
  deviceSettings?: ReactNode
  queueSettings?: ReactNode
}

export function YouPage({
  state,
  submit,
  demo,
  onSignOut,
  deviceSettings,
  queueSettings,
}: YouPageProps) {
  const [days, setDays] = useState(7)
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const today = todayDate()
  const start = shiftDate(today, 1 - days)
  const report = selectAnalytics(state, start, today)
  const categories = report.categories.filter((item) => item.amount !== 0)
  const positiveTotal = categories.reduce((sum, item) => sum + Math.max(item.amount, 0), 0)
  const profile = state.profile

  function exportTransactions() {
    const exportRows = sortTransactions(state.transactions).map((item) => [
      item.date,
      transactionNames[item.kind],
      item.amount,
      item.category ?? '',
      state.accounts.find((account) => account.id === item.accountId)?.name ?? '',
      state.accounts.find((account) => account.id === item.toAccountId)?.name ?? '',
      item.method ?? '',
      item.note,
      item.id,
      item.referenceId ?? '',
    ])
    download(
      `pocko-transactions-${today}.csv`,
      'text/csv',
      [
        'Date,Type,Amount (paise),Category,From account,To account,Method,Note,ID,Reference ID',
        ...exportRows.map((row) => row.map(csvCell).join(',')),
      ].join('\r\n'),
    )
  }

  return (
    <>
      <PageTitle
        title="You"
        description="Your spending insights, preferences and data."
        actions={
          <Button variant="secondary" onClick={() => setOpen(true)} disabled={!profile}>
            <UserRound size={17} /> Edit profile
          </Button>
        }
      />
      <div className="section-title analytics-title">
        <div>
          <h2>Money in and out</h2>
          <p>
            {displayDate(start)} – {displayDate(today)}
          </p>
        </div>
        <div className="segment analytics-segment" aria-label="Analytics period">
          <button type="button" aria-pressed={days === 7} onClick={() => setDays(7)}>
            7 days
          </button>
          <button type="button" aria-pressed={days === 30} onClick={() => setDays(30)}>
            30 days
          </button>
        </div>
      </div>
      <div className="two-col summary-grid">
        <div className="summary-card summary-mint">
          <ArrowDownLeft size={22} />
          <span>Income</span>
          <strong>{money(report.income, true)}</strong>
          <small>Income entries, less any reversals</small>
        </div>
        <div className="summary-card summary-lavender">
          <ArrowUpRight size={22} />
          <span>Net spending</span>
          <strong>{money(report.spending, true)}</strong>
          <small>Expenses after refunds and reversals</small>
        </div>
      </div>
      <div className="two-col page-grid">
        <WeeklySpending state={state} days={days} title="Spending over time" />
        <section className="panel content-panel">
          <SectionTitle title="Spending by category" />
          {categories.length ? (
            <div className="category-list">
              {categories.map((item) => {
                const Icon = categoryIcon(item.category)
                return (
                  <div className="detail-progress" key={item.category}>
                    <div>
                      <span>
                        <Icon size={17} /> {item.category}
                      </span>
                      <strong>{money(item.amount)}</strong>
                    </div>
                    <Progress
                      value={item.amount}
                      max={positiveTotal}
                      label={`${item.category} share of positive spending`}
                    />
                  </div>
                )
              })}
            </div>
          ) : (
            <EmptyState
              icon={SlidersHorizontal}
              title="No spending in this period"
              description="Once you record expenses, you’ll see the categories here."
            />
          )}
        </section>
        <section className="panel content-panel">
          <SectionTitle
            title="Your settings"
            description={
              demo
                ? 'This workspace is stored in this browser.'
                : 'Your data is tied to your Pocko account.'
            }
          />
          <ul className="simple-list settings-list">
            <li>
              <span className="icon-tile tile-lavender">
                <UserRound size={18} />
              </span>
              <div>
                <strong>{profile?.name || 'Profile'}</strong>
                <small>{demo ? 'Local workspace' : 'Supabase account'}</small>
              </div>
              <Button variant="ghost" onClick={() => setOpen(true)} disabled={!profile}>
                Edit
              </Button>
            </li>
            <li>
              <span className="icon-tile tile-mint">
                <Bell size={18} />
              </span>
              <div>
                <strong>In-app reminders</strong>
                <small>{profile?.reminders ? 'On' : 'Off'}</small>
              </div>
              <Button
                variant="ghost"
                disabled={!profile}
                onClick={async () => {
                  if (!profile) return
                  try {
                    setMessage('')
                    await submit({ type: 'profile', ...profile, reminders: !profile.reminders })
                  } catch (error) {
                    setMessage(error instanceof Error ? error.message : 'Unable to update reminders.')
                  }
                }}
              >
                {profile?.reminders ? 'Turn off' : 'Turn on'}
              </Button>
            </li>
          </ul>
          {message && (
            <p className="form-error" role="alert">
              {message}
            </p>
          )}
          {deviceSettings}
          {queueSettings}
        </section>
        <section className="panel content-panel">
          <SectionTitle title="Privacy and exports" description="Save a copy of your records." />
          <ul className="simple-list settings-list">
            <li>
              <span className="icon-tile tile-mist">
                <Download size={18} />
              </span>
              <div>
                <strong>Transaction history</strong>
                <small>CSV file for spreadsheets</small>
              </div>
              <Button variant="ghost" onClick={exportTransactions}>
                Export CSV
              </Button>
            </li>
            <li>
              <span className="icon-tile tile-mist">
                <FileJson size={18} />
              </span>
              <div>
                <strong>Workspace data</strong>
                <small>Accounts, allocations, plans and more</small>
              </div>
              <Button
                variant="ghost"
                onClick={() =>
                  download(
                    `pocko-workspace-${today}.json`,
                    'application/json',
                    JSON.stringify(
                      {
                        format: 1,
                        exportedAt: new Date().toISOString(),
                        currency: 'INR',
                        amounts: 'paise',
                        data: state,
                      },
                      null,
                      2,
                    ),
                  )
                }
              >
                Export JSON
              </Button>
            </li>
          </ul>
          <p className="form-hint setting-privacy">
            <ShieldCheck size={17} /> Exports contain financial details. Keep them somewhere private.
          </p>
          <Button variant="secondary" onClick={() => void onSignOut()}>
            <LogOut size={16} />
            {demo ? 'Leave local workspace' : 'Sign out'}
          </Button>
        </section>
      </div>
      {open && profile && (
        <Sheet title="Edit your profile" onClose={() => setOpen(false)}>
          <AsyncForm
            submitLabel="Save profile"
            onSuccess={() => setOpen(false)}
            onSubmit={async (data) => {
              await submit({
                ...profile,
                type: 'profile',
                name: formText(data, 'name'),
                reminders: data.has('reminders'),
              })
            }}
          >
            <Field label="Name">
              <input name="name" required maxLength={60} defaultValue={profile.name} />
            </Field>
            <label className="checkbox-field">
              <input type="checkbox" name="reminders" defaultChecked={profile.reminders} /> Show private
              reminders in Pocko
            </label>
          </AsyncForm>
        </Sheet>
      )}
    </>
  )
}

export function RemindersSheet({
  state,
  submit,
  onClose,
}: {
  state: State
  submit: SubmitCommand
  onClose: () => void
}) {
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [pendingId, setPendingId] = useState<string>()
  const date = todayDate()
  const reminders = [...state.reminders].sort(
    (a, b) => Number(a.completed) - Number(b.completed) || a.date.localeCompare(b.date),
  )
  async function complete(reminderId: string) {
    setError('')
    setPendingId(reminderId)
    try {
      await submit({ type: 'complete-reminder', reminderId })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to mark the reminder done.')
    } finally {
      setPendingId(undefined)
    }
  }
  return (
    <Sheet title="Reminders" description="Only you can see these reminders." onClose={onClose}>
      {!state.profile?.reminders && (
        <p className="form-hint">
          <LockKeyhole size={15} /> In-app reminder alerts are turned off in You.
        </p>
      )}
      {adding ? (
        <AsyncForm
          submitLabel="Save reminder"
          onSuccess={() => setAdding(false)}
          onSubmit={async (data) => {
            await submit({
              type: 'reminder',
              date: formText(data, 'date'),
              text: formText(data, 'text'),
            })
          }}
        >
          <Field label="Reminder">
            <input name="text" maxLength={200} required placeholder="What would you like to remember?" />
          </Field>
          <Field label="Date">
            <input name="date" type="date" required defaultValue={date} min={date} />
          </Field>
        </AsyncForm>
      ) : (
        <>
          {reminders.length ? (
            <ul className="simple-list reminder-list">
              {reminders.map((item) => (
                <li key={item.id}>
                  <span className={`icon-tile ${item.completed ? 'tile-mint' : 'tile-lavender'}`}>
                    {item.completed ? <CircleCheck size={18} /> : <Bell size={18} />}
                  </span>
                  <div>
                    <strong>{item.text}</strong>
                    <small>
                      {item.completed
                        ? 'Done'
                        : item.date === date
                          ? 'Today'
                          : item.date < date
                            ? `Overdue · ${displayDate(item.date)}`
                            : displayDate(item.date)}
                    </small>
                  </div>
                  {!item.completed && (
                    <Button
                      variant="ghost"
                      onClick={() => void complete(item.id)}
                      disabled={pendingId != null}
                    >
                      {pendingId === item.id ? 'Saving…' : 'Mark done'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No reminders yet"
              icon={Bell}
              description="Use a private reminder for an upcoming repayment or money task."
            />
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button onClick={() => setAdding(true)}>
            <Plus size={17} /> Add reminder
          </Button>
        </>
      )}
    </Sheet>
  )
}

function csvCell(value: string | number) {
  const text =
    typeof value === 'number'
      ? String(value)
      : /^[\s\u0000-\u0020]*[=+\-@]/.test(value)
        ? `'${value}`
        : value
  return `"${text.replace(/"/g, '""')}"`
}

function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
