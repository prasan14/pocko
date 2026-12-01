import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type AriaAttributes,
  type ButtonHTMLAttributes,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  ArrowLeftRight,
  Bell,
  Bike,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Coffee,
  CreditCard,
  HeartPulse,
  House,
  Landmark,
  List,
  Plus,
  ReceiptText,
  Settings,
  ShoppingBag,
  Target,
  Tickets,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'

export type MiloMood = 'hello' | 'focus' | 'celebrate' | 'care' | 'sleep'

export function Milo({ mood = 'hello', className = '' }: { mood?: MiloMood; className?: string }) {
  return <img className={`milo-image ${className}`} src={`/milo/${mood}.svg`} alt="" draggable={false} />
}

export function Brand() {
  return (
    <span className="brand" aria-label="Pocko">
      <img src="/pocko.svg" className="brand-symbol" alt="" />
      <span>
        pocko<span className="brand-period">.</span>
      </span>
    </span>
  )
}

const navigation = [
  { to: '/', label: 'Today', icon: House },
  { to: '/activity', label: 'Activity', icon: ArrowLeftRight },
  { to: '/plan', label: 'Plan', icon: CalendarDays },
  { to: '/grow', label: 'Grow', icon: Target },
  { to: '/you', label: 'You', icon: Settings },
] as const

export interface AppShellProps {
  children: ReactNode
  profileName: string
  demo: boolean
  sample?: boolean
  online: boolean
  queued?: number
  reminderCount?: number
  onQuickAdd: () => void
  onAssistant: () => void
  onReminders: () => void
}

export function AppShell({
  children,
  profileName,
  demo,
  sample = true,
  online,
  queued = 0,
  reminderCount = 0,
  onQuickAdd,
  onAssistant,
  onReminders,
}: AppShellProps) {
  const location = useLocation()
  const reducedMotion = useReducedMotion()
  const current = navigation.find((item) => item.to === location.pathname)?.label ?? 'Pocko'
  const initials =
    profileName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'P'
  const links = navigation.map(({ to, label, icon: Icon }) => (
    <NavLink
      key={to}
      to={to}
      end={to === '/'}
      className={({ isActive }) => `nav-link${isActive ? ' nav-active' : ''}`}
    >
      <Icon size={20} strokeWidth={1.85} />
      <span>{label}</span>
    </NavLink>
  ))
  const localLabel = sample ? 'Demo' : 'Local'
  const localStatus = online ? (sample ? 'Demo mode' : 'Local workspace') : `${localLabel} · offline`
  const status = demo ? localStatus : online ? '' : 'Offline'

  return (
    <div className="pocko-shell">
      <a className="skip-link" href="#pocko-main">
        Skip to content
      </a>
      <aside className="sidebar">
        <NavLink to="/" className="brand-link">
          <Brand />
        </NavLink>
        <nav className="desktop-nav" aria-label="Main navigation">
          {links}
        </nav>
        <div className="sidebar-bottom">
          <button className="sidebar-milo" type="button" onClick={onAssistant} aria-label="Ask Milo">
            <span className="sidebar-avatar">
              <Milo />
            </span>
            <span>
              <strong>Ask Milo</strong>
              <small>Your money companion</small>
            </span>
            <ChevronRight size={15} />
          </button>
          <NavLink className="sidebar-profile" to="/you">
            <span className="avatar">{initials}</span>
            <span>
              <strong>{profileName || 'Pocko'}</strong>
              <small>{demo ? `${localLabel} workspace` : 'Your account'}</small>
            </span>
            <ChevronDown size={15} />
          </NavLink>
        </div>
      </aside>
      <div className="shell-body">
        <header className="topbar">
          <NavLink to="/" className="brand-link mobile-brand">
            <Brand />
          </NavLink>
          <span className="desktop-breadcrumb">{current}</span>
          <div className="topbar-actions">
            {status && (
              <span className={`mode-badge${!online ? ' mode-offline' : ''}`}>
                <i />
                {status}
              </span>
            )}
            {!!queued && (
              <span className="queue-badge" title={`${queued} expenses await sync`}>
                {queued} queued
              </span>
            )}
            <button
              className="button button-icon bell-button"
              type="button"
              aria-label="Reminders"
              onClick={onReminders}
            >
              <Bell size={19} strokeWidth={1.8} />
              {!!reminderCount && <i />}
            </button>
            <button className="button button-primary header-add" type="button" onClick={onQuickAdd}>
              <Plus size={17} strokeWidth={2.2} />
              <span>Quick add</span>
            </button>
            <button
              className="button button-icon mobile-milo"
              type="button"
              aria-label="Ask Milo"
              onClick={onAssistant}
            >
              <Milo />
            </button>
          </div>
        </header>
        <motion.main
          id="pocko-main"
          className="main-content"
          key={location.pathname}
          initial={reducedMotion ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          {children}
        </motion.main>
      </div>
      <nav className="mobile-nav" aria-label="Main navigation">
        {links.slice(0, 3)}
        <button className="mobile-quick" type="button" onClick={onQuickAdd} aria-label="Quick add">
          <Plus size={24} strokeWidth={2} />
        </button>
        {links.slice(3)}
      </nav>
    </div>
  )
}

export function Button({
  children,
  className = '',
  variant = 'primary',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
}) {
  return (
    <button type={type} className={`button button-${variant} ${className}`} {...props}>
      {children}
    </button>
  )
}

export function PageTitle({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="page-title">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {actions && <div className="page-title-actions">{actions}</div>}
    </div>
  )
}

export function SectionTitle({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="section-title">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </div>
  )
}

export function Sheet({
  title,
  description,
  children,
  onClose,
}: {
  title: string
  description?: string
  children: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="sheet-inner">
        <div className="sheet-grip" />
        <div className="sheet-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            className="button button-icon"
            onClick={onClose}
          >
            <X size={21} strokeWidth={1.8} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function AsyncForm({
  children,
  onSubmit,
  className = '',
  submitLabel,
  onSuccess,
}: {
  children: ReactNode
  onSubmit: (data: FormData) => void | Promise<void>
  className?: string
  submitLabel?: string
  onSuccess?: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError(undefined)
    const data = new FormData(event.currentTarget)
    try {
      await onSubmit(data)
      onSuccess?.()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong. Please try again.')
    } finally {
      setPending(false)
    }
  }
  return (
    <form className={`form ${className}`} onSubmit={submit}>
      {children}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {submitLabel && (
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : submitLabel}
        </Button>
      )}
    </form>
  )
}

export function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  const labelId = useId()
  const helpId = useId()
  const control =
    isValidElement<AriaAttributes>(children) &&
    typeof children.type === 'string' &&
    ['input', 'select', 'textarea'].includes(children.type)
      ? cloneElement(children, {
          'aria-labelledby': labelId,
          'aria-describedby': help ? helpId : children.props['aria-describedby'],
        })
      : children
  return (
    <label className="field">
      <span id={labelId}>{label}</span>
      {control}
      {help && <small id={helpId}>{help}</small>}
    </label>
  )
}

export function MoneyField({
  label = 'Amount',
  name = 'amount',
  defaultValue,
  required = true,
  placeholder = '0.00',
  signed = false,
}: {
  label?: string
  name?: string
  defaultValue?: string | number
  required?: boolean
  placeholder?: string
  signed?: boolean
}) {
  return (
    <Field label={label}>
      <span className="money-input">
        <span aria-hidden="true">₹</span>
        <input
          aria-label={label}
          name={name}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          required={required}
          pattern={signed ? '-?[0-9]+([.][0-9]{1,2})?' : '[0-9]+([.][0-9]{1,2})?'}
          defaultValue={defaultValue}
          placeholder={placeholder}
        />
      </span>
    </Field>
  )
}

export function EmptyState({
  title,
  description,
  icon: Icon = List,
  action,
}: {
  title: string
  description?: string
  icon?: LucideIcon
  action?: ReactNode
}) {
  return (
    <div className="empty-state">
      <span className="icon-tile">
        <Icon size={21} />
      </span>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  )
}

export function Progress({
  value,
  max,
  label,
  className = '',
}: {
  value: number
  max: number
  label: string
  className?: string
}) {
  const proportion = max > 0 ? Math.max(0, Math.min(value / max, 1)) : 0
  return (
    <span
      className={`progress-track ${className}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(proportion * 100)}
    >
      <span style={{ width: `${proportion * 100}%` }} />
    </span>
  )
}

export function categoryIcon(category?: string): LucideIcon {
  switch (category) {
    case 'Food & drink':
      return Coffee
    case 'Transport':
      return Bike
    case 'Shopping':
      return ShoppingBag
    case 'Bills':
      return ReceiptText
    case 'Health':
      return HeartPulse
    case 'Entertainment':
      return Tickets
    default:
      return List
  }
}

export const accountIcon = { bank: Landmark, cash: Wallet, credit: CreditCard }
