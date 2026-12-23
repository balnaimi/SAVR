import type { Language } from './types'

const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte', 'petabyte'] as const

function localeTag(language: Language): string {
  return language === 'ar' ? 'ar' : 'en'
}

export function formatNumber(value: number, language: Language, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat(localeTag(language), { maximumFractionDigits }).format(value)
}

export function formatBytes(bytes: number, language: Language): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return new Intl.NumberFormat(localeTag(language), {
      style: 'unit',
      unit: 'byte',
      unitDisplay: 'short'
    }).format(0)
  }
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1)
  const unit = BYTE_UNITS[exponent]!
  const value = bytes / 1024 ** exponent
  const maximumFractionDigits = value >= 100 ? 0 : value >= 10 ? 1 : 2
  return new Intl.NumberFormat(localeTag(language), {
    style: 'unit',
    unit,
    unitDisplay: 'short',
    maximumFractionDigits
  }).format(value)
}

export function formatPercent(value: number, language: Language): string {
  return new Intl.NumberFormat(localeTag(language), {
    style: 'percent',
    maximumFractionDigits: value > 0 && value < 0.01 ? 2 : value >= 0.995 ? 0 : 1
  }).format(value)
}

export function formatDateTime(iso: string, language: Language): string {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return iso
  return new Intl.DateTimeFormat(localeTag(language), {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date)
}

export function formatDate(iso: string, language: Language): string {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return iso
  return new Intl.DateTimeFormat(localeTag(language), { dateStyle: 'medium' }).format(date)
}

export function formatDuration(milliseconds: number, language: Language): string {
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000))
  const formatter = (unit: 'hour' | 'minute' | 'second', value: number): string =>
    new Intl.NumberFormat(localeTag(language), {
      style: 'unit',
      unit,
      unitDisplay: 'narrow',
      maximumFractionDigits: 0
    }).format(value)
  if (totalSeconds < 60) return formatter('second', totalSeconds)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${formatter('hour', hours)} ${formatter('minute', minutes)}`
  return `${formatter('minute', minutes)} ${formatter('second', seconds)}`
}
