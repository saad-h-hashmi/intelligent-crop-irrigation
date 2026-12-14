// Splits a newest-first list into days: Today, Yesterday, then dates.
import { useMemo } from 'react'
import { useI18n } from '../i18n/index.jsx'

export function useByDay(items = [], key) {
  const { t, fmt } = useI18n()
  return useMemo(() => {
    const groups = []
    const today = new Date()
    const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
    for (const item of items) {
      const d = new Date(item[key])
      const k = dayKey(d)
      let g = groups[groups.length - 1]
      if (!g || g.key !== k) {
        const label = k === dayKey(today) ? t('time.today') : k === dayKey(yesterday) ? t('time.yesterday') : fmt.date(d, { weekday: 'long', day: 'numeric', month: 'long' })
        g = { key: k, label, items: [] }
        groups.push(g)
      }
      g.items.push(item)
    }
    return groups
  }, [items, key, t, fmt])
}
