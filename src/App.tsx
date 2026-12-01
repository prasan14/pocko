import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AssistantSheet } from './AssistantSheet'
import { DeviceSettings } from './DeviceSettings'
import { usePocko } from './data/PockoProvider'
import { supabase } from './data/supabase'
import { todayDate } from './domain/finance'
import { parseMoney } from './domain/money'
import type { CommandInput } from './domain/types'
import type { MoneyDraft } from './support/assistant'
import { disablePush, pushConfigured } from './support/push'
import { ActivityPage, AppShell, AuthScreen, Button, GrowPage, OnboardingScreen, PlanPage, QuickAddSheet, RemindersSheet, TodayPage, YouPage } from './ui'
import type { OnboardingDetails } from './ui/welcome'
import './supplement.css'

type QuickStart = { type?: 'expense' | 'income' | 'transfer' | 'card-payment'; amount?: number; note?: string; category?: MoneyDraft['category']; method?: MoneyDraft['method']; accountId?: string }

export function App() {
  const pocko = usePocko()
  const location = useLocation()
  const navigate = useNavigate()
  const [surface, open] = useState<'quick' | 'assistant' | 'reminders'>()
  const [prefill, setPrefill] = useState<QuickStart>()
  const [notice, setNotice] = useState('')
  const state = pocko.state

  useEffect(() => {
    if (!new URLSearchParams(location.search).has('reminders') || !state?.profile) return
    open('reminders')
    navigate(location.pathname, { replace: true })
  }, [location.pathname, location.search, navigate, state?.profile])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 5500)
    return () => window.clearTimeout(timer)
  }, [notice])

  function close() { open(undefined) }
  function quick(initial?: QuickStart) {
    setPrefill(initial)
    open('quick')
  }
  function showAssistant() { open('assistant') }
  function showReminders() { open('reminders') }
  function report(error: unknown) { setNotice(error instanceof Error ? error.message : 'Something went wrong. Try again.') }

  async function submit(input: CommandInput) {
    const result = await pocko.run(input)
    if (result === 'queued') setNotice('Expense saved on this device. Pocko will sync it when you’re online.')
    return result
  }

  async function signOut() {
    close()
    try {
      if (pocko.mode === 'supabase' && pocko.session && supabase && pushConfigured) {
        await disablePush(supabase, pocko.session.id).catch(() => {
          setNotice('You can also revoke Pocko’s notifications in your browser settings.')
        })
      }
      await pocko.signOut()
      navigate('/', { replace: true })
    } catch (error) {
      report(error)
    }
  }

  async function onboard(details: OnboardingDetails) {
    if (!pocko.session || !state) return
    const { name, dailyBudget, savingsPercent, reminders, accountName, accountKind, openingBalance } = details
    await submit({ type: 'profile', name, dailyBudget, savingsPercent, reminders })
    if (!state.accounts.length) {
      await submit({ type: 'account', name: accountName, kind: accountKind, openingBalance, date: todayDate() })
    }
    navigate('/', { replace: true })
  }

  const alert = notice && <div role="status" className="pocko-notice">{notice}</div>
  if (pocko.loading) return <main className="pocko-loading" aria-busy="true"><img src="/pocko.svg" alt="Pocko" /><p>Opening your workspace…</p></main>

  if (!pocko.session) return <>
    <AuthScreen configured={pocko.configured} signIn={pocko.signIn} signUp={pocko.signUp} startDemo={() => void pocko.startDemo().catch(report)} startLocal={pocko.configured ? undefined : () => void pocko.startFresh().catch(report)} />
    {alert}
  </>

  if (!state) return <main className="pocko-loading"><img src="/pocko.svg" alt="Pocko" /><h1>Workspace unavailable</h1><p role="alert">{pocko.error ?? 'Check your connection and reopen Pocko.'}</p><Button onClick={() => window.location.reload()}>Try again</Button><Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>{alert}</main>

  if (!state.profile || !state.accounts.length) return <><OnboardingScreen onComplete={onboard} signOut={() => void signOut()} initialName={state.profile?.name} openingAccountOptional={state.accounts.length > 0} />{alert}</>

  const dueReminders = state.profile.reminders ? state.reminders.filter(item => !item.completed && item.date <= todayDate()).length : 0
  const queueSettings = pocko.queued > 0 ? <div className="device-row">
    <div><strong>Offline expense queue</strong><p>{pocko.queued} pending expense{pocko.queued === 1 ? '' : 's'}. {pocko.failedQueue > 0 && 'Some entries need attention.'}</p></div>
    <Button type="button" variant="secondary" onClick={() => void pocko.retryQueue().catch(report)} disabled={!pocko.online}>Retry sync</Button>
    {pocko.queue.map(item => <div className="device-row w-full" key={item.id}>
      <div><strong>{item.command.note || 'Expense'}</strong><p>{item.error || 'Waiting to sync'}</p></div>
      <Button type="button" variant="ghost" onClick={() => {
        if (window.confirm('Discard this unsynced expense?')) void pocko.discardQueued(item.id).catch(report)
      }}>Discard</Button>
    </div>)}
  </div> : undefined

  return <AppShell profileName={state.profile.name} demo={pocko.mode === 'demo'} sample={pocko.session.id === 'sample'} online={pocko.online} queued={pocko.queued} reminderCount={dueReminders} onQuickAdd={() => quick()} onAssistant={showAssistant} onReminders={showReminders}>
    <Routes>
      <Route index element={<TodayPage state={state} submit={submit} onQuickAdd={quick} onAssistant={showAssistant} />} />
      <Route path="/activity" element={<ActivityPage state={state} submit={submit} onQuickAdd={quick} />} />
      <Route path="/plan" element={<PlanPage state={state} submit={submit} />} />
      <Route path="/grow" element={<GrowPage state={state} submit={submit} />} />
      <Route path="/you" element={<YouPage state={state} submit={submit} demo={pocko.mode === 'demo'} onSignOut={() => void signOut()} deviceSettings={<DeviceSettings client={pocko.mode === 'supabase' ? supabase : null} ownerId={pocko.session.id} />} queueSettings={queueSettings} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    {surface === 'quick' && <QuickAddSheet state={state} submit={submit} initial={prefill} onClose={close} />}
    {surface === 'assistant' && <AssistantSheet state={state} onClose={close} onDraft={draft => {
      try { quick({ ...draft, amount: parseMoney(draft.amount) }) } catch (error) { report(error) }
    }} />}
    {surface === 'reminders' && <RemindersSheet state={state} submit={submit} onClose={close} />}
    {alert}
  </AppShell>
}
