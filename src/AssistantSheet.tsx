import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Mic, Send, Volume2 } from 'lucide-react'
import { cashBalance, selectToday } from './domain/finance'
import { formatMoney } from './domain/money'
import type { State } from './domain/types'
import { askMilo, type MiloAnswer, type MoneyDraft } from './support/assistant'
import { recognitionConstructor } from './support/speech'
import { Button, Milo, Sheet } from './ui/components'

const examples = ['What’s left today?', 'How much did I save?', 'Who owes me?']
const destinations = { plan: '/plan', grow: '/grow', owed: '/activity?tab=owed' } as const

export function AssistantSheet({ state, onDraft, onClose }: { state: State; onDraft: (draft: MoneyDraft) => void; onClose: () => void }) {
  const [input, setInput] = useState('')
  const [answer, setAnswer] = useState<MiloAnswer>()
  const [listening, setListening] = useState(false)
  const [speechError, setSpeechError] = useState('')
  const recognition = useRef<InstanceType<NonNullable<ReturnType<typeof recognitionConstructor>>> | null>(null)
  const Recognition = recognitionConstructor()
  const mayRead = 'speechSynthesis' in window

  useEffect(() => () => {
    recognition.current?.abort()
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  }, [])

  function reply(message: string) {
    if (!message.trim()) return
    const today = selectToday(state)
    const owed = state.debts.reduce((total, debt) => total + (debt.direction === 'lent' ? debt.remaining : 0), 0)
    const youOwe = state.debts.reduce((total, debt) => total + (debt.direction === 'borrowed' ? debt.remaining : 0), 0)
    setInput(message)
    setAnswer(askMilo(message, {
      leftToday: formatMoney(today.remaining),
      flex: formatMoney(today.flex),
      savings: formatMoney(today.savings),
      liquidity: formatMoney(cashBalance(state)),
      owed: `Others owe you ${formatMoney(owed)}. You owe ${formatMoney(youOwe)}.`,
    }, state))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    reply(input)
  }

  function dictate() {
    setSpeechError('')
    if (!Recognition) return
    if (listening) {
      recognition.current?.abort()
      return
    }
    const next = new Recognition()
    recognition.current = next
    next.lang = 'en-IN'
    next.continuous = false
    next.interimResults = false
    next.onresult = (event) => {
      const spoken = event.results[0]?.[0]?.transcript
      if (spoken) setInput(spoken)
    }
    next.onerror = (event) => {
      if (event.error !== 'aborted') setSpeechError('Dictation is unavailable. You can still type your message.')
      setListening(false)
    }
    next.onend = () => setListening(false)
    try {
      next.start()
      setListening(true)
    } catch {
      setSpeechError('Dictation is unavailable. You can still type your message.')
    }
  }

  return <Sheet title="Ask Milo" onClose={onClose}>
    <div className="milo-conversation">
      <div className="milo-conversation-avatar"><Milo mood={listening ? 'focus' : 'hello'} /></div>
      <div aria-live="polite">
        <p>{answer?.text ?? 'Hi! Ask about today’s allowance, your savings, or money owed. You can also ask me to draft a transaction.'}</p>
        {answer && mayRead && <button type="button" className="text-button" onClick={() => {
          window.speechSynthesis.cancel()
          const voice = new SpeechSynthesisUtterance(answer.text)
          voice.lang = 'en-IN'
          window.speechSynthesis.speak(voice)
        }}><Volume2 size={16} /> Read reply</button>}
      </div>
    </div>
    {answer?.draft && <Button type="button" onClick={() => onDraft(answer.draft!)}>Review draft <ArrowRight size={17} /></Button>}
    {answer?.link && <Link to={destinations[answer.link]} className="text-button milo-open-page" onClick={onClose}>Open {answer.link === 'owed' ? 'Money Owed' : answer.link === 'grow' ? 'Grow' : 'Plan'} <ArrowRight size={16} /></Link>}
    <div className="milo-suggestions" aria-label="Sample commands">{examples.map(example => <button key={example} type="button" onClick={() => reply(example)}>{example}</button>)}</div>
    <form className="milo-form" onSubmit={submit}>
      <label><span className="visually-hidden">Message Milo</span><input value={input} onChange={event => setInput(event.target.value)} placeholder="Message Milo" maxLength={240} /></label>
      {Recognition && <Button type="button" variant={listening ? 'primary' : 'secondary'} aria-label={listening ? 'Stop dictation' : 'Start browser dictation'} title="Use browser dictation" onClick={dictate}><Mic size={18} /></Button>}
      <Button type="submit" aria-label="Send message" disabled={!input.trim()}><Send size={18} /></Button>
    </form>
    {listening && <p className="milo-voice-note" role="status">Listening…</p>}
    {speechError && <p className="milo-voice-note" role="status">{speechError}</p>}
    {Recognition && <small className="milo-voice-note">Dictation uses your browser’s speech service.</small>}
  </Sheet>
}
