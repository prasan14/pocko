import { useState } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  CircleCheck,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react'
import type { AccountKind } from '../domain/types'
import { AsyncForm, Brand, Button, Field, Milo, MoneyField } from './components'
import { formAmount, formText } from './form-utils'

export interface AuthScreenProps {
  configured: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<boolean>
  startDemo: () => void
  startLocal?: () => void
}

export function AuthScreen({ configured, signIn, signUp, startDemo, startLocal }: AuthScreenProps) {
  const [mode, setMode] = useState<'welcome' | 'signin' | 'signup'>('welcome')
  const [notice, setNotice] = useState(false)
  const isSignup = mode === 'signup'
  return (
    <main className="welcome-shell">
      <div className="welcome-main">
        <Brand />
        <div className="welcome-content">
          {mode === 'welcome' ? (
            <>
              <span className="welcome-mark">
                <Sparkles size={17} /> Your money companion
              </span>
              <h1>
                Little steps.
                <br />
                <em>Bigger savings.</em>
              </h1>
              <p>
                Make a plan for today, put a little aside for tomorrow, and build better money habits
                with Milo the otter.
              </p>
              <Milo className="welcome-mobile-milo" />
              <div className="welcome-buttons">
                {configured ? (
                  <>
                    <Button type="button" onClick={() => setMode('signup')}>
                      Create an account <ArrowRight size={18} />
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setMode('signin')}>
                      Sign in
                    </Button>
                    <Button type="button" variant="ghost" onClick={startDemo}>
                      Explore the demo
                    </Button>
                  </>
                ) : (
                  <>
                    <Button type="button" onClick={startDemo}>
                      Explore the demo <ArrowRight size={18} />
                    </Button>
                    {startLocal && (
                      <Button type="button" variant="secondary" onClick={startLocal}>
                        Start a blank local workspace
                      </Button>
                    )}
                    <p className="auth-note">
                      <LockKeyhole size={16} /> This workspace runs locally in your browser. Supabase
                      sign-in is available after configuration.
                    </p>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <button
                className="text-button back-link"
                type="button"
                onClick={() => {
                  setMode('welcome')
                  setNotice(false)
                }}
              >
                <ChevronLeft size={17} /> Back
              </button>
              <h1>{isSignup ? 'Get started.' : 'Welcome back.'}</h1>
              <p>
                {isSignup
                  ? 'Create a private space for your money.'
                  : 'Sign in to pick up where you left off.'}
              </p>
              <AsyncForm
                key={mode}
                className="auth-form"
                submitLabel={isSignup ? 'Create account' : 'Sign in'}
                onSubmit={async (data) => {
                  const email = formText(data, 'email')
                  const password = String(data.get('password') || '')
                  if (isSignup) setNotice(!(await signUp(email, password)))
                  else await signIn(email, password)
                }}
              >
                <Field label="Email address">
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@example.com"
                  />
                </Field>
                <Field label="Password">
                  <input
                    name="password"
                    type="password"
                    minLength={isSignup ? 8 : undefined}
                    required
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                  />
                </Field>
                {notice && (
                  <p className="inline-success" role="status">
                    <CircleCheck size={17} /> Check your inbox for a confirmation link.
                  </p>
                )}
              </AsyncForm>
              <button
                className="text-button auth-switch"
                type="button"
                onClick={() => {
                  setMode(isSignup ? 'signin' : 'signup')
                  setNotice(false)
                }}
              >
                {isSignup ? 'Already have an account? Sign in' : 'New to Pocko? Create an account'}
              </button>
            </>
          )}
        </div>
        <span className="welcome-privacy">
          <ShieldCheck size={16} /> Private by design
        </span>
      </div>
      <div className="welcome-art" aria-hidden="true">
        <span className="welcome-orbit orbit-one" />
        <span className="welcome-orbit orbit-two" />
        <Sparkles className="welcome-sparkle" size={35} />
        <Milo />
        <p>Meet Milo.</p>
      </div>
    </main>
  )
}

export interface OnboardingDetails {
  name: string
  dailyBudget: number
  savingsPercent: number
  reminders: boolean
  accountName: string
  accountKind: AccountKind
  openingBalance: number
}

export interface OnboardingScreenProps {
  onComplete: (details: OnboardingDetails) => void | Promise<void>
  signOut: () => void
  initialName?: string
  openingAccountOptional?: boolean
}

export function OnboardingScreen({
  onComplete,
  signOut,
  initialName,
  openingAccountOptional,
}: OnboardingScreenProps) {
  const [accountKind, setAccountKind] = useState<AccountKind>('bank')
  const [savings, setSavings] = useState(70)
  return (
    <main className="onboarding-shell">
      <header>
        <Brand />
        <Button variant="ghost" onClick={signOut}>
          Leave setup
        </Button>
      </header>
      <div className="onboard-grid">
        <div className="onboard-visual">
          <span className="welcome-mark">
            <Sparkles size={16} /> Meet your companion
          </span>
          <h1>Let’s make a plan.</h1>
          <p>
            A daily allowance gives you room to spend today and set something aside at the end of the
            day.
          </p>
          <Milo />
        </div>
        <div className="onboard-form panel">
          <AsyncForm
            submitLabel="Open Pocko"
            onSubmit={(data) => {
              const balance = formAmount(data, 'openingBalance', true)
              return onComplete({
                name: formText(data, 'name'),
                dailyBudget: formAmount(data, 'dailyBudget'),
                savingsPercent: savings,
                reminders: data.has('reminders'),
                accountName: formText(data, 'accountName'),
                accountKind,
                openingBalance: accountKind === 'credit' ? -Math.abs(balance) : balance,
              })
            }}
          >
            <div className="onboard-section">
              <span className="icon-tile">
                <Sparkles size={19} />
              </span>
              <div>
                <h2>Make it yours</h2>
                <p>Choose how you’d like Milo to greet you and plan your day.</p>
              </div>
            </div>
            <Field label="Your name">
              <input
                name="name"
                defaultValue={initialName}
                required
                maxLength={60}
                autoComplete="given-name"
                placeholder="What should Milo call you?"
              />
            </Field>
            <MoneyField name="dailyBudget" label="Daily allowance" defaultValue="1200" />
            <Field
              label={`Unused allowance split · ${savings}% savings / ${100 - savings}% Flex`}
              help="Pocko applies this split after you approve a daily review."
            >
              <input
                type="range"
                name="savingsPercent"
                min="0"
                max="100"
                step="1"
                value={savings}
                onChange={(event) => setSavings(Number(event.target.value))}
              />
            </Field>
            <div className="onboard-section">
              <span className="icon-tile">
                <Wallet size={19} />
              </span>
              <div>
                <h2>Add an account</h2>
                <p>Enter the balance you want to start tracking from today.</p>
              </div>
            </div>
            <div className="form-grid">
              <Field label="Account name">
                <input
                  name="accountName"
                  placeholder="e.g. Main bank"
                  required={!openingAccountOptional}
                  maxLength={80}
                />
              </Field>
              <Field label="Account type">
                <select
                  name="accountKind"
                  value={accountKind}
                  onChange={(event) => setAccountKind(event.target.value as AccountKind)}
                >
                  <option value="bank">Bank account</option>
                  <option value="cash">Cash</option>
                  <option value="credit">Credit card</option>
                </select>
              </Field>
            </div>
            <MoneyField
              name="openingBalance"
              label={accountKind === 'credit' ? 'Card balance owed' : 'Current balance'}
              defaultValue="0"
              signed={accountKind === 'bank'}
            />
            <label className="checkbox-field">
              <input name="reminders" type="checkbox" defaultChecked /> Show private reminders in Pocko
            </label>
          </AsyncForm>
        </div>
      </div>
    </main>
  )
}
