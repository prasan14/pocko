export const MAX_PAISE = 100_000_000_000

export function formatMoney(paise: number, minimumFractionDigits = 0): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', minimumFractionDigits, maximumFractionDigits: 2,
  }).format(paise / 100)
}

export function parseMoney(text: string): number {
  const input = text.trim().replace(/^(-?)\s*₹\s*/, '$1')
  if (!/^-?(?:\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(input)) {
    throw new Error('Enter a rupee amount with up to two decimal places.')
  }
  const [whole = '', fraction = ''] = input.replace(/[-,]/g, '').split('.')
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(paise) || paise > MAX_PAISE) throw new Error('Enter a smaller amount.')
  return input.startsWith('-') && paise !== 0 ? -paise : paise
}
