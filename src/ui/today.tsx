import { useId, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  CircleCheck,
  CircleHelp,
  LockKeyhole,
  Plus,
  Sparkle,
  Sparkles,
  Wallet,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { selectAnalytics, selectToday, shiftDate, todayDate } from '../domain/finance'
import type { State } from '../domain/types'
import {
  AsyncForm,
  Button,
  EmptyState,
  Milo,
  MoneyField,
  PageTitle,
  Progress,
  SectionTitle,
  Sheet,
} from './components'
import { sortTransactions, TransactionRows } from './activity-bits'
import { displayDate, formAmount, formText, money, type SubmitCommand } from './form-utils'

export interface TodayPageProps {
  state: State
  submit: SubmitCommand
  onQuickAdd: () => void
  onAssistant: () => void
}

export function TodayPage({ state, submit, onQuickAdd, onAssistant }: TodayPageProps) {
  const [reviewOpen, setReviewOpen] = useState(false)
  const [balanceHelp, setBalanceHelp] = useState(false)
  const today = selectToday(state)
  const shortName = state.profile?.name?.split(/\s+/)[0] || 'friend'
  const hours = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: 'Asia/Kolkata',
    }).format(new Date()),
  )
  const greeting =
    hours >= 5 && hours < 12
      ? 'Good morning'
      : hours >= 12 && hours < 17
        ? 'Good afternoon'
        : 'Good evening'
  const recent = sortTransactions(state.transactions).slice(0, 4)
  const reviewed = !!today.review
  const mood = today.overspent ? 'care' : reviewed ? 'celebrate' : 'hello'
  const remaining = Math.max(0, today.remaining)
  const remainingMoney = money(reviewed ? 0 : remaining, true)

  return (
    <>
      <PageTitle
        eyebrow={displayDate(today.date, { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`${greeting}, ${shortName}.`}
        description="Here’s where your money stands today."
      />
      <div className="dashboard-grid">
        <section className="allowance-card" aria-labelledby="allowance-label">
          <span className="allowance-orbit allowance-orbit-one" />
          <span className="allowance-orbit allowance-orbit-two" />
          <span className="allowance-orbit allowance-orbit-three" />
          <div className="allowance-top">
            <span className="allowance-icon">
              <Wallet size={19} strokeWidth={1.9} />
            </span>
            <button
              className="allowance-help"
              aria-label="How is safe to spend calculated?"
              type="button"
              onClick={() => setBalanceHelp(true)}
            >
              <CircleHelp size={19} />
            </button>
          </div>
          <div className="allowance-value">
            <p id="allowance-label">Safe to spend today</p>
            <strong className={remainingMoney.length > 12 ? 'allowance-amount-compact' : undefined}>
              {remainingMoney}
            </strong>
          </div>
          <Progress
            className="allowance-progress"
            value={today.spent}
            max={today.funded}
            label="Daily allowance spent"
          />
          <div className="allowance-legend">
            <span>{money(today.spent)} spent</span>
            <span>{money(today.funded)} funded allowance</span>
          </div>
        </section>
        <section className="milo-card">
          <Sparkle size={22} className="milo-card-sparkle" aria-hidden="true" />
          <Milo mood={mood} />
          <div className="milo-card-copy">
            <span className="milo-card-overline">
              <Sparkles size={14} /> A note from Milo
            </span>
            <h2>
              {today.overspent
                ? 'We can make a plan.'
                : reviewed
                  ? 'Nice work today!'
                  : 'Small steps add up.'}
            </h2>
            <p>
              {today.overspent
                ? 'Take a look at today’s spending and choose how to recover.'
                : reviewed
                  ? 'You’ve taken care of today’s review.'
                  : 'A little room in your allowance today can grow into something good.'}
            </p>
            <button className="text-button" type="button" onClick={onAssistant}>
              Ask Milo <ArrowRight size={15} />
            </button>
          </div>
        </section>
        <div className="wallet-group" aria-label="Your allocations">
          <AmountCard
            tone="mint"
            title="Protected savings"
            amount={today.savings}
            description="Set aside for later"
            to="/grow"
            icon={<LockKeyhole size={18} />}
          />
          <AmountCard
            tone="lavender"
            title="Flex Wallet"
            amount={today.flex}
            description="Extra room to spend"
            to="/plan"
            icon={<Wallet size={18} />}
          />
        </div>
        <section className="panel daily-card">
          <span className={`icon-tile ${reviewed ? 'tile-mint' : 'tile-lavender'}`}>
            {reviewed ? <CircleCheck size={20} /> : <CalendarDays size={20} />}
          </span>
          <div>
            <h2>Daily review</h2>
            <p>
              {reviewed
                ? 'Your review is complete.'
                : today.overspent
                  ? 'Review spending and choose your recovery.'
                  : 'Decide how to set aside today’s unused allowance.'}
            </p>
          </div>
          <button
            className="round-action"
            type="button"
            onClick={() => setReviewOpen(true)}
            aria-label={reviewed ? 'View daily review' : 'Review today'}
          >
            <ArrowRight size={19} />
          </button>
        </section>
        <section className="panel recent-card">
          <SectionTitle
            title="Recent activity"
            actions={
              <Link className="text-button" to="/activity">
                View all <ArrowUpRight size={15} />
              </Link>
            }
          />
          {recent.length ? (
            <TransactionRows transactions={recent} accounts={state.accounts} />
          ) : (
            <EmptyState
              title="A fresh start"
              description="Your first transaction will appear here."
              action={
                <Button variant="secondary" onClick={onQuickAdd}>
                  <Plus size={16} /> Add a transaction
                </Button>
              }
            />
          )}
        </section>
        <WeeklySpending state={state} />
      </div>
      {reviewOpen && <ReviewSheet state={state} submit={submit} onClose={() => setReviewOpen(false)} />}
      {balanceHelp && (
        <Sheet title="Safe to spend today" onClose={() => setBalanceHelp(false)}>
          <p className="sheet-copy">
            Your allowance is limited by today’s budget and funds available after protected savings,
            goals, and Flex. Purchases paid from the daily allowance reduce what’s left. Money other
            people owe you does not count as available funds.
          </p>
          <Button onClick={() => setBalanceHelp(false)}>Got it</Button>
        </Sheet>
      )}
    </>
  )
}

function AmountCard({
  tone,
  title,
  amount,
  description,
  to,
  icon,
}: {
  tone: 'mint' | 'lavender'
  title: string
  amount: number
  description: string
  to: string
  icon: ReactNode
}) {
  return (
    <Link className={`amount-card amount-${tone}`} to={to}>
      <span className="amount-top">
        <span className="amount-icon">{icon}</span>
        <ArrowUpRight size={16} />
      </span>
      <span className="amount-title">{title}</span>
      <strong>{money(amount, true)}</strong>
      <span className="amount-description">{description}</span>
    </Link>
  )
}

export function ReviewSheet({
  state,
  submit,
  date = todayDate(),
  onClose,
}: {
  state: State
  submit: SubmitCommand
  date?: string
  onClose: () => void
}) {
  const today = selectToday(state, date)
  const review = today.review
  const savingsPercent = state.profile?.savingsPercent ?? 70
  const maxRecovery = today.recoveryAvailable
  const shortfall = review?.shortfall ?? today.overspent
  const savings = review?.savings ?? today.projectedSavings
  const flex = review?.flex ?? today.projectedFlex
  return (
    <Sheet
      title={review ? 'Daily review complete' : 'Review your day'}
      description={displayDate(date, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })}
      onClose={onClose}
    >
      <div className="review-summary">
        <Milo mood={review ? 'celebrate' : shortfall ? 'care' : 'focus'} />
        <div>
          <span>{shortfall ? 'Allowance overspent' : 'Unused funded allowance'}</span>
          <strong>{money(shortfall || savings + flex, true)}</strong>
          <small>
            {money(review?.spent ?? today.spent)} spent from {money(review?.funded ?? today.funded)}{' '}
            funded
          </small>
        </div>
      </div>
      {!!shortfall ? (
        <p className="sheet-copy">
          {review
            ? `${money(review.recovery)} was moved from Flex to cover overspending.`
            : 'You can use Flex to cover some or all of the shortfall. Any remainder stays recorded as overspending.'}
        </p>
      ) : (
        <div className="review-allocation">
          <div>
            <span>
              <LockKeyhole size={16} /> Protected savings
            </span>
            <strong>{money(savings, true)}</strong>
            {!review && <small>{savingsPercent}%</small>}
          </div>
          <div>
            <span>
              <Wallet size={16} /> Flex Wallet
            </span>
            <strong>{money(flex, true)}</strong>
            {!review && <small>{100 - savingsPercent}%</small>}
          </div>
        </div>
      )}
      {review ? (
        <Button type="button" onClick={onClose}>
          Done
        </Button>
      ) : (
        <AsyncForm
          submitLabel="Approve daily review"
          onSuccess={onClose}
          onSubmit={async (data) => {
            const recovery = formText(data, 'recovery') ? formAmount(data, 'recovery') : undefined
            if (recovery != null && recovery > maxRecovery)
              throw new Error(`Flex recovery can be at most ${money(maxRecovery, true)}.`)
            await submit({ type: 'review', date, recovery })
          }}
        >
          {maxRecovery > 0 && (
            <MoneyField
              label={`Cover from Flex (up to ${money(maxRecovery, true)})`}
              name="recovery"
              required={false}
            />
          )}
          <p className="form-hint">
            Your approval closes the day and applies any allocations shown above.
          </p>
        </AsyncForm>
      )}
    </Sheet>
  )
}

export function WeeklySpending({
  state,
  days = 7,
  title = 'Weekly spending',
}: {
  state: State
  days?: number
  title?: string
}) {
  const titleId = useId()
  const date = todayDate()
  const report = selectAnalytics(state, shiftDate(date, 1 - days), date)
  const totals = new Map(report.daily.map((item) => [item.date, item.spending]))
  const chart = Array.from({ length: days }, (_, index) => {
    const iso = shiftDate(date, index + 1 - days)
    return {
      key: iso,
      day: displayDate(iso, days > 7 ? { day: 'numeric' } : { weekday: 'short' }),
      amount: (totals.get(iso) ?? 0) / 100,
    }
  })
  return (
    <section className="panel spending-card" aria-labelledby={titleId}>
      <div className="section-title">
        <div>
          <h2 id={titleId}>{title}</h2>
          <p>Last {days} days</p>
        </div>
        <span className="icon-tile tile-mist">
          <ChartNoAxesCombined size={19} />
        </span>
      </div>
      <strong className="spending-total">{money(report.spending, true)}</strong>
      <div className="spending-chart">
        <ResponsiveContainer width="100%" height={114}>
          <BarChart
            data={chart}
            margin={{ left: -12, right: 1, top: 3, bottom: 0 }}
            barCategoryGap={days > 7 ? '24%' : '32%'}
            accessibilityLayer
          >
            <CartesianGrid vertical={false} stroke="#ebeaee" strokeDasharray="3 4" />
            <YAxis hide domain={([minimum, maximum]) => [Math.min(minimum, 0), Math.max(maximum, 1)]} />
            <XAxis
              dataKey="day"
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#65636c', fontSize: 11, fontWeight: 750 }}
              height={23}
              interval={days > 14 ? 4 : 0}
            />
            <Tooltip
              cursor={{ fill: '#f5f5f5' }}
              formatter={(value) => [money(Math.round(Number(value) * 100), true), 'Net spent']}
            />
            <Bar dataKey="amount" radius={[5, 5, 2, 2]} maxBarSize={35} isAnimationActive={false}>
              {chart.map((item) => (
                <Cell key={item.key} fill={item.key === date ? '#5945E8' : '#DCD6FF'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
