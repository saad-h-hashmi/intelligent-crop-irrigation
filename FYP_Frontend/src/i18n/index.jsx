import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import en from './en.js'
import ur from './ur.js'
import { CROPS_UR, FERTILITY, FERTILIZERS_UR, SOILS, STAGES_UR } from './agri.js'
import { storage } from '../lib/storage.js'

const DICTS = { en, ur }
const LOCALES = { en: 'en-PK', ur: 'ur-PK' }
const I18nContext = createContext(null)

function lookup(dict, key) {
  return key.split('.').reduce((node, part) => (node == null ? undefined : node[part]), dict)
}

function interpolate(text, params) {
  if (!params || typeof text !== 'string') return text
  return text.replace(/\{(\w+)\}/g, (m, name) => (params[name] === undefined || params[name] === null ? m : String(params[name])))
}

/** A date-only string ("2026-11-07") is a calendar day, not a moment: read it in local time. */
function toDate(v) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-').map(Number)
    return new Date(y, m - 1, d)
  }
  return new Date(v)
}

let urduFontRequested = false
function loadUrduFont() {
  if (urduFontRequested) return
  urduFontRequested = true
  // Only the Arabic-script subset, and only when someone chooses Urdu.
  import('@fontsource/noto-nastaliq-urdu/arabic-400.css')
  import('@fontsource/noto-nastaliq-urdu/arabic-700.css')
}

function initialLang() {
  const saved = storage.get('fyp.lang')
  if (saved === 'en' || saved === 'ur') return saved
  try {
    if ((navigator.language || '').toLowerCase().startsWith('ur')) return 'ur'
  } catch {
    /* ignore */
  }
  return 'en'
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(initialLang)

  useEffect(() => {
    const root = document.documentElement
    root.lang = lang
    root.dir = lang === 'ur' ? 'rtl' : 'ltr'
    if (lang === 'ur') loadUrduFont()
  }, [lang])

  const setLang = useCallback((next) => {
    setLangState(next)
    storage.set('fyp.lang', next)
  }, [])

  const value = useMemo(() => {
    const dict = DICTS[lang]
    const locale = LOCALES[lang]
    const t = (key, params) => {
      let text = lookup(dict, key)
      if (text === undefined) text = lookup(en, key)
      if (text === undefined) return key
      return interpolate(text, params)
    }
    const numFmt = (digits) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: 0, numberingSystem: 'latn' })
    const fmt = {
      num(v, digits = 1) {
        if (v === null || v === undefined || Number.isNaN(Number(v))) return '–'
        return numFmt(digits).format(Number(v))
      },
      date(v, opts = { day: 'numeric', month: 'short' }) {
        if (!v) return '–'
        return new Intl.DateTimeFormat(locale, { ...opts, numberingSystem: 'latn' }).format(toDate(v))
      },
      time(v) {
        if (!v) return '–'
        return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', numberingSystem: 'latn', hourCycle: lang === 'ur' ? 'h23' : undefined }).format(new Date(v))
      },
      dateTime(v) {
        if (!v) return '–'
        return new Intl.DateTimeFormat(locale, {
          weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', numberingSystem: 'latn',
          hourCycle: lang === 'ur' ? 'h23' : undefined,
        }).format(new Date(v))
      },
      weekday(v) {
        return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(toDate(v))
      },
      /** "3 minutes ago", "in 2 hours" */
      relative(v, now = Date.now()) {
        if (!v) return '–'
        const diffS = (new Date(v).getTime() - now) / 1000
        const abs = Math.abs(diffS)
        if (abs < 45) return t('time.justNow')
        const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'long' })
        const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]
        for (const [unit, size] of units) {
          if (abs >= size || unit === 'minute') return rtf.format(Math.round(diffS / size), unit)
        }
        return t('time.justNow')
      },
      /** 125 -> "2:05" */
      duration(seconds) {
        if (seconds === null || seconds === undefined) return '–'
        const s = Math.max(0, Math.round(seconds))
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
      },
    }
    const names = {
      crop: (name) => (lang === 'ur' ? CROPS_UR[name] || name : name),
      stage: (name) => (lang === 'ur' ? STAGES_UR[name] || name : name),
      fertilizer: (name) => (lang === 'ur' ? FERTILIZERS_UR[name] || name : name),
      soil: (code) => (SOILS[code] ? SOILS[code][lang] : code || '–'),
      fertility: (code) => (FERTILITY[code] ? FERTILITY[code][lang] : code || '–'),
    }
    return { lang, setLang, dir: lang === 'ur' ? 'rtl' : 'ltr', locale, t, fmt, names }
  }, [lang, setLang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside <LanguageProvider>')
  return ctx
}
