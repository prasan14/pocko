import type { CommandInput } from '../domain/types'
import { formatMoney, parseMoney } from '../domain/money'

export type SubmitCommand = (command: CommandInput) => Promise<unknown> | unknown

export function formText(data: FormData, key: string) {
  return String(data.get(key) ?? '').trim()
}

export function formAmount(data: FormData, key = 'amount', signed = false) {
  const paise = parseMoney(formText(data, key))
  if (!signed && paise < 0) throw new Error('Enter a positive amount.')
  return paise
}

export function amountInput(paise: number) {
  return (paise / 100).toFixed(2).replace(/\.00$/, '')
}

export function displayDate(
  isoDate: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
) {
  return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(
    new Date(`${isoDate}T12:00:00Z`),
  )
}

export function money(paise: number, forceDecimals = false) {
  return formatMoney(paise, forceDecimals || paise % 100 !== 0 ? 2 : 0)
}

export const accountNames = { bank: 'Bank account', cash: 'Cash', credit: 'Credit card' } as const
