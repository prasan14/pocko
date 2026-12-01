import { useState } from 'react'
import {
  ArrowRight,
  CalendarDays,
  CircleCheck,
  Flame,
  LockKeyhole,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
  Trophy,
  Wallet,
} from 'lucide-react'
import { selectAnalytics, selectToday, stats, todayDate } from '../domain/finance'
import { categories, type Category, type Goal, type State } from '../domain/types'
import {
  AsyncForm,
  Button,
  EmptyState,
  Field,
  Milo,
  MoneyField,
  PageTitle,
  Progress,
  SectionTitle,
  Sheet,
} from './components'
import { amountInput, displayDate, formAmount, formText, money, type SubmitCommand } from './form-utils'
import { ReviewSheet } from './today'

export function PlanPage({ state, submit }: { state: State; submit: SubmitCommand }) {
  const today = selectToday(state)
  const [open, setOpen] = useState<'budget' | 'cycle' | 'category' | 'review' | 'release' | null>(null)
  const [category, setCategory] = useState<Category>('Food & drink')
  const [reviewDate, setReviewDate] = useState(today.date)
  const [releaseFrom, setReleaseFrom] = useState<'savings' | 'flex'>('flex')
  const profile = state.profile
  const cycle = today.cycle
  const report = selectAnalytics(state, cycle?.startDate, today.date)
  const close = () => setOpen(null)
  const budgetLabel = cycle
    ? `${displayDate(cycle.startDate)} – ${displayDate(cycle.endDate)}`
    : 'This month'
  return (
    <>
      <PageTitle
        title="Plan"
        description="Set a pace that works for you."
        actions={
          <Button onClick={() => setOpen('budget')}>
            <SlidersHorizontal size={18} /> Edit default allowance
          </Button>
        }
      />
      <div className="two-col summary-grid">
        <section className="summary-card summary-violet">
          <CalendarDays size={22} />
          <span>Daily allowance</span>
          <strong>{money(today.limit, true)}</strong>
          <small>{money(today.funded)} funded today</small>
        </section>
        <section className="summary-card summary-mint">
          <LockKeyhole size={21} />
          <span>Protected savings / Flex</span>
          <strong>
            {profile?.savingsPercent ?? 70}:{100 - (profile?.savingsPercent ?? 70)}
          </strong>
          <small>Split for unused funded daily allowance</small>
        </section>
      </div>
      <div className="two-col page-grid">
        <section className="panel content-panel">
          <SectionTitle
            title="Budget cycles"
            description="Plan an allowance for a specific date range."
            actions={
              <Button variant="secondary" onClick={() => setOpen('cycle')}>
                <Plus size={16} /> Add cycle
              </Button>
            }
          />
          {state.cycles.length ? (
            <ul className="simple-list">
              {[...state.cycles]
                .sort((a, b) => b.startDate.localeCompare(a.startDate))
                .map((item) => (
                  <li key={item.id}>
                    <span className="icon-tile tile-lavender">
                      <CalendarDays size={18} />
                    </span>
                    <div>
                      <strong>{item.name}</strong>
                      <small>
                        {displayDate(item.startDate)} – {displayDate(item.endDate)} ·{' '}
                        {money(item.dailyBudget)}/day
                      </small>
                    </div>
                    <strong>{money(item.limit)}</strong>
                  </li>
                ))}
            </ul>
          ) : (
            <EmptyState
              icon={CalendarDays}
              title="No budget cycle yet"
              description="Your default allowance still applies."
            />
          )}
          {cycle && (
            <div className="detail-progress">
              <div>
                <span>Net spending in cycle</span>
                <strong>
                  {money(report.spending)} / {money(cycle.limit)}
                </strong>
              </div>
              <Progress label="Current cycle spending" value={report.spending} max={cycle.limit} />
            </div>
          )}
        </section>
        <section className="panel content-panel">
          <SectionTitle
            title="Category budgets"
            description={`Track limits for ${budgetLabel.toLocaleLowerCase()}.`}
            actions={
              <Button variant="secondary" onClick={() => setOpen('category')}>
                <Plus size={16} /> Set limit
              </Button>
            }
          />
          {state.categoryBudgets.length ? (
            <div className="category-list">
              {state.categoryBudgets.map((item) => {
                const total =
                  report.categories.find((entry) => entry.category === item.category)?.amount ?? 0
                return (
                  <div className="detail-progress" key={item.category}>
                    <div>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          setCategory(item.category)
                          setOpen('category')
                        }}
                      >
                        {item.category}
                      </button>
                      <strong>
                        {money(total)} / {money(item.limit)}
                      </strong>
                    </div>
                    <Progress label={`${item.category} spending`} value={total} max={item.limit} />
                  </div>
                )
              })}
            </div>
          ) : (
            <EmptyState
              icon={SlidersHorizontal}
              title="No category limits yet"
              description="Start with a category you want to keep an eye on."
            />
          )}
        </section>
        <section className="panel content-panel">
          <SectionTitle
            title="Daily reviews"
            description="Decide what happens to unused funds after each day."
          />
          <div className="daily-date-form">
            <Field label="Review date">
              <input
                type="date"
                aria-label="Review date"
                max={today.date}
                value={reviewDate}
                onChange={(event) => setReviewDate(event.target.value)}
              />
            </Field>
            <Button variant="secondary" onClick={() => setOpen('review')} disabled={!reviewDate}>
              Open review <ArrowRight size={16} />
            </Button>
          </div>
          {state.reviews.length > 0 && (
            <ul className="simple-list">
              {[...state.reviews]
                .sort((a, b) => b.date.localeCompare(a.date))
                .slice(0, 7)
                .map((item) => (
                  <li key={item.date}>
                    <span className="icon-tile tile-mint">
                      <CircleCheck size={18} />
                    </span>
                    <div>
                      <strong>
                        {displayDate(item.date, { weekday: 'long', day: 'numeric', month: 'short' })}
                      </strong>
                      <small>
                        {money(item.savings)} saved · {money(item.flex)} to Flex
                        {item.shortfall > 0 ? ` · ${money(item.shortfall)} shortfall` : ''}
                      </small>
                    </div>
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => {
                        setReviewDate(item.date)
                        setOpen('review')
                      }}
                    >
                      View <ArrowRight size={15} />
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </section>
        <section className="panel content-panel">
          <SectionTitle
            title="Funded allocations"
            description="Money set aside within your tracked accounts."
            actions={
              <Button
                variant="secondary"
                onClick={() => setOpen('release')}
                disabled={today.savings <= 0 && today.flex <= 0}
              >
                Release funds
              </Button>
            }
          />
          <div className="allocation-totals">
            <div>
              <span>Protected savings</span>
              <strong>{money(today.savings, true)}</strong>
            </div>
            <div>
              <span>Flex Wallet</span>
              <strong>{money(today.flex, true)}</strong>
            </div>
          </div>
          {state.allocations.length ? (
            <ul className="simple-list">
              {state.allocations.slice(0, 7).map((item) => (
                <li key={item.id}>
                  <span
                    className={`icon-tile ${item.bucket === 'flex' ? 'tile-lavender' : 'tile-mint'}`}
                  >
                    {item.bucket === 'flex' ? <Wallet size={17} /> : <LockKeyhole size={17} />}
                  </span>
                  <div>
                    <strong>
                      {item.bucket === 'savings'
                        ? 'Protected savings'
                        : item.bucket === 'flex'
                          ? 'Flex Wallet'
                          : (state.goals.find((goal) => goal.id === item.goalId)?.name ?? 'Goal')}
                    </strong>
                    <small>
                      {displayDate(item.date)} · {allocationLabels[item.reason]}
                    </small>
                  </div>
                  <strong>
                    {item.delta > 0 ? '+' : ''}
                    {money(item.delta)}
                  </strong>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={Wallet}
              title="No allocations yet"
              description="An approved review can move unused funds here."
            />
          )}
        </section>
      </div>
      {open === 'review' && (
        <ReviewSheet state={state} submit={submit} date={reviewDate} onClose={close} />
      )}
      {open === 'budget' && profile && (
        <Sheet
          title="Edit your daily allowance"
          description="Set the default allowance and how unused funds are split."
          onClose={close}
        >
          <AsyncForm
            submitLabel="Save allowance"
            onSuccess={close}
            onSubmit={async (data) => {
              await submit({
                type: 'profile',
                ...profile,
                dailyBudget: formAmount(data, 'dailyBudget'),
                savingsPercent: Number(formText(data, 'savingsPercent')),
              })
            }}
          >
            <MoneyField
              label="Daily allowance"
              name="dailyBudget"
              defaultValue={amountInput(profile.dailyBudget)}
            />
            <Field
              label="Protected savings share (%)"
              help="The rest goes to Flex after an approved daily review."
            >
              <input
                name="savingsPercent"
                type="number"
                min="0"
                max="100"
                step="1"
                defaultValue={profile.savingsPercent}
                required
              />
            </Field>
          </AsyncForm>
        </Sheet>
      )}
      {open === 'cycle' && (
        <Sheet title="Add a budget cycle" onClose={close}>
          <AsyncForm
            submitLabel="Save cycle"
            onSuccess={close}
            onSubmit={async (data) => {
              await submit({
                type: 'cycle',
                name: formText(data, 'name'),
                startDate: formText(data, 'startDate'),
                endDate: formText(data, 'endDate'),
                dailyBudget: formAmount(data, 'dailyBudget'),
                limit: formAmount(data, 'limit'),
              })
            }}
          >
            <Field label="Name">
              <input name="name" required maxLength={80} placeholder="e.g. December" />
            </Field>
            <div className="form-grid">
              <Field label="Starts">
                <input name="startDate" type="date" required defaultValue={today.date} />
              </Field>
              <Field label="Ends">
                <input name="endDate" type="date" required />
              </Field>
            </div>
            <MoneyField
              name="dailyBudget"
              label="Daily allowance"
              defaultValue={amountInput(today.limit)}
            />
            <MoneyField name="limit" label="Cycle limit" />
          </AsyncForm>
        </Sheet>
      )}
      {open === 'category' && (
        <Sheet title="Set a category budget" onClose={close}>
          <AsyncForm
            submitLabel="Save limit"
            onSuccess={close}
            onSubmit={async (data) => {
              await submit({ type: 'category-budget', category, limit: formAmount(data, 'limit') })
            }}
          >
            <Field label="Category">
              <select value={category} onChange={(event) => setCategory(event.target.value as Category)}>
                {categories.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>
            <MoneyField
              key={category}
              name="limit"
              label="Budget limit"
              defaultValue={
                state.categoryBudgets.find((item) => item.category === category)?.limit != null
                  ? amountInput(state.categoryBudgets.find((item) => item.category === category)!.limit)
                  : undefined
              }
            />
          </AsyncForm>
        </Sheet>
      )}
      {open === 'release' && (
        <Sheet
          title="Release an allocation"
          description="Released funds become available to fund your allowance again."
          onClose={close}
        >
          <AsyncForm
            submitLabel="Confirm release"
            onSuccess={close}
            onSubmit={async (data) => {
              await submit({
                type: 'release',
                from: releaseFrom,
                amount: formAmount(data),
                date: todayDate(),
              })
            }}
          >
            <Field label="Release from">
              <select
                value={releaseFrom}
                onChange={(event) => setReleaseFrom(event.target.value as 'savings' | 'flex')}
              >
                <option value="flex">Flex Wallet · {money(today.flex)}</option>
                <option value="savings">Protected savings · {money(today.savings)}</option>
              </select>
            </Field>
            <MoneyField />
            <p className="form-hint">
              This changes the money you’ve set aside. Your account balance stays the same.
            </p>
          </AsyncForm>
        </Sheet>
      )}
    </>
  )
}

const allocationLabels = {
  review: 'Daily review',
  recovery: 'Overspending recovery',
  expense: 'Flex spend',
  refund: 'Refund',
  reversal: 'Reversal',
  contribution: 'Goal contribution',
  release: 'Released',
} as const

export function GrowPage({ state, submit }: { state: State; submit: SubmitCommand }) {
  const [newGoal, setNewGoal] = useState(false)
  const [selected, setSelected] = useState<Goal>()
  const today = selectToday(state)
  const { xp, level, streak, achievements, nextLevelXP } = stats(state)
  const achievementIcons: Record<string, typeof Star> = {
    'first-step': Star,
    'daily-check-in': CircleCheck,
    'on-a-roll': Flame,
    'goal-getter': Target,
  }

  return (
    <>
      <PageTitle
        title="Grow"
        description="Save for what matters and see the habits you’re building."
        actions={
          <Button onClick={() => setNewGoal(true)}>
            <Plus size={18} /> New goal
          </Button>
        }
      />
      <div className="two-col summary-grid">
        <section className="summary-card summary-mint grow-saving">
          <LockKeyhole size={22} />
          <span>Protected savings</span>
          <strong>{money(today.savings, true)}</strong>
          <small>
            {money(state.goals.reduce((total, goal) => total + goal.saved, 0))} also set aside in goals
          </small>
          <Milo mood="celebrate" />
        </section>
        <section className="summary-card summary-lavender level-card">
          <Trophy size={22} />
          <span>Level {level}</span>
          <strong>{xp} XP</strong>
          <Progress value={xp % 100} max={100} label="Progress to the next level" />
          <small>
            {nextLevelXP - xp} XP to level {level + 1} · {streak} day{streak === 1 ? '' : 's'} in a row
          </small>
        </section>
      </div>
      <div className="two-col page-grid">
        <section className="panel content-panel">
          <SectionTitle title="Goals" description="Give your savings a purpose." />
          {state.goals.length ? (
            <div className="goal-list">
              {state.goals.map((goal) => (
                <article className="goal-card" key={goal.id}>
                  <span
                    className={`icon-tile ${goal.saved >= goal.target ? 'tile-mint' : 'tile-lavender'}`}
                  >
                    {goal.saved >= goal.target ? <CircleCheck size={21} /> : <Target size={21} />}
                  </span>
                  <div>
                    <h3>{goal.name}</h3>
                    <p>
                      {money(goal.saved)} of {money(goal.target)}
                      {goal.dueDate ? ` · ${displayDate(goal.dueDate)}` : ''}
                    </p>
                    <Progress value={goal.saved} max={goal.target} label={`${goal.name} funded`} />
                  </div>
                  <button
                    className="round-action"
                    type="button"
                    aria-label={`Fund ${goal.name}`}
                    onClick={() => setSelected(goal)}
                    disabled={goal.saved >= goal.target}
                  >
                    <Plus size={18} />
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Target}
              title="Set something aside"
              description="Create your first savings goal."
              action={
                <Button variant="secondary" onClick={() => setNewGoal(true)}>
                  New goal
                </Button>
              }
            />
          )}
        </section>
        <section className="panel content-panel">
          <SectionTitle
            title="Achievements"
            description="A little recognition for looking after your money."
          />
          <div className="achievements">
            {achievements.map(({ id, title, description, earned }) => {
              const Icon = achievementIcons[id] ?? Star
              return (
                <article className={`achievement${earned ? ' achievement-unlocked' : ''}`} key={id}>
                  <span className="icon-tile">
                    <Icon size={20} />
                  </span>
                  <div>
                    <h3>{title}</h3>
                    <p>{description}</p>
                  </div>
                  {earned && (
                    <span className="achievement-earned">
                      <Sparkles size={14} /> Earned
                    </span>
                  )}
                </article>
              )
            })}
          </div>
        </section>
      </div>
      {newGoal && (
        <Sheet title="Create a goal" onClose={() => setNewGoal(false)}>
          <AsyncForm
            submitLabel="Create goal"
            onSuccess={() => setNewGoal(false)}
            onSubmit={async (data) => {
              await submit({
                type: 'goal',
                name: formText(data, 'name'),
                target: formAmount(data, 'target'),
                dueDate: formText(data, 'dueDate') || undefined,
              })
            }}
          >
            <Field label="Goal name">
              <input name="name" required maxLength={80} placeholder="e.g. Weekend away" />
            </Field>
            <MoneyField name="target" label="Target amount" />
            <Field label="Target date (optional)">
              <input name="dueDate" type="date" min={today.date} />
            </Field>
          </AsyncForm>
        </Sheet>
      )}
      {selected && (
        <Sheet
          title={`Fund ${selected.name}`}
          description={`${money(selected.target - selected.saved, true)} left to reach your goal.`}
          onClose={() => setSelected(undefined)}
        >
          <AsyncForm
            submitLabel="Add to goal"
            onSuccess={() => setSelected(undefined)}
            onSubmit={async (data) => {
              await submit({
                type: 'contribute',
                goalId: selected.id,
                date: today.date,
                amount: formAmount(data),
                from: formText(data, 'from') as 'savings' | 'flex' | 'unallocated',
              })
            }}
          >
            <MoneyField />
            <Field label="Fund from">
              <select name="from">
                <option value="savings">Protected savings · {money(today.savings)}</option>
                <option value="flex">Flex Wallet · {money(today.flex)}</option>
                <option value="unallocated">Unallocated funds</option>
              </select>
            </Field>
          </AsyncForm>
        </Sheet>
      )}
    </>
  )
}
