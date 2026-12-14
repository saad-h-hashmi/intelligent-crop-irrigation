import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { MessageCircleQuestion, RotateCcw, SendHorizontal, Sparkles, X } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { useAssistantChat, useAssistantStatus } from '../lib/queries.js'
import { isDemo } from '../lib/api.js'
import Markdown from './Markdown.jsx'

/** The farm assistant: a button in the corner that opens a chat panel. */
export default function ChatWidget() {
  const { t, lang } = useI18n()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([]) // {role: 'user'|'model', text, error?}
  const [draft, setDraft] = useState('')
  const status = useAssistantStatus()
  const chat = useAssistantChat()
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const enabled = status.data?.enabled !== false

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 250)
  }, [open])
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, chat.isPending])
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const send = async (text) => {
    const message = text.trim()
    if (!message || chat.isPending) return
    const history = messages.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text }))
    setMessages((list) => [...list, { role: 'user', text: message }])
    setDraft('')
    try {
      const res = await chat.mutateAsync({ message, language: lang, history: history.slice(-10) })
      setMessages((list) => [...list, { role: 'model', text: res.reply, demo: !!res.demo }])
    } catch (err) {
      const code = err.code || err.data?.code
      const text =
        code === 'assistant_not_configured' ? t('assistant.notConfigured')
          : err.status === 429 ? t('assistant.tooMany')
            : code === 'busy' ? t('assistant.busy')
              : err.status === 0 ? t('errors.network')
                : err.data?.detail || t('assistant.failed')
      setMessages((list) => [...list, { role: 'model', text, error: true, retry: message }])
    }
  }

  return (
    <>
      <motion.button
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-5 end-5 z-50 flex h-14 items-center gap-2 rounded-full bg-canal-deep ps-4 pe-5 font-semibold text-white shadow-[0_18px_40px_-14px_rgb(8_48_59/0.9)] sm:bottom-6 sm:end-6"
        whileHover={{ y: -3, scale: 1.02 }}
        whileTap={{ scale: 0.97 }}
        aria-expanded={open}
        aria-controls="farm-assistant"
      >
        {open ? <X className="size-5" aria-hidden /> : <MessageCircleQuestion className="size-5" aria-hidden />}
        <span className="hidden sm:inline">{open ? t('common.close') : t('assistant.open')}</span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.section
            id="farm-assistant"
            aria-label={t('assistant.title')}
            className="fixed inset-x-2 bottom-24 top-20 z-50 flex flex-col overflow-hidden rounded-[1.75rem] border border-line bg-surface shadow-lift sm:inset-x-auto sm:end-6 sm:top-auto sm:h-[min(640px,calc(100dvh-8.5rem))] sm:w-[420px]"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
          >
            <header className="relative overflow-hidden bg-canal-deep px-5 pb-4 pt-4 text-white">
              <div className="pointer-events-none absolute -end-10 -top-16 size-44 rounded-full bg-canal-300/25 blur-2xl" aria-hidden />
              <div className="relative flex items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-semibold">
                    <Sparkles className="size-4 text-wheat-100" aria-hidden /> {t('assistant.title')}
                  </h2>
                  <p className="text-sm text-canal-100">{t('assistant.subtitle')}</p>
                </div>
                {messages.length > 0 && (
                  <button onClick={() => setMessages([])} className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.8rem] text-canal-100 hover:bg-white/10 hover:text-white">
                    <RotateCcw className="size-3.5" aria-hidden /> {t('assistant.clear')}
                  </button>
                )}
              </div>
            </header>

            <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
              {!enabled && <p className="rounded-2xl bg-warn-50 px-4 py-3 text-sm text-warn-ink">{t('assistant.notConfigured')}</p>}
              <Bubble role="model">{t('assistant.welcome')}</Bubble>
              {messages.length === 0 && enabled && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {t('assistant.suggestions').map((s) => (
                    <button key={s} onClick={() => send(s)} className="rounded-full border border-line bg-paper px-3 py-1.5 text-start text-sm text-ink-2 transition hover:border-canal-300 hover:bg-canal-50 hover:text-ink">
                      {s}
                    </button>
                  ))}
                </div>
              )}
              {messages.map((m, i) => (
                <Bubble key={i} role={m.role} error={m.error} dir={textDir(m.text)}>
                  {m.role === 'model' && !m.error ? <Markdown text={m.text} /> : m.text}
                  {m.demo && <p className="mt-2 text-[0.75rem] text-ink-3">{t('assistant.demoReply')}</p>}
                  {m.error && m.retry && (
                    <button className="mt-2 text-sm font-semibold underline underline-offset-2" onClick={() => {
                      setMessages((list) => list.slice(0, -2))
                      send(m.retry)
                    }}>
                      {t('common.retry')}
                    </button>
                  )}
                </Bubble>
              ))}
              {chat.isPending && (
                <div className="flex items-center gap-2 ps-1 text-sm text-ink-3" role="status">
                  <span className="flex gap-1" aria-hidden>
                    {[0, 1, 2].map((d) => (
                      <motion.span key={d} className="size-1.5 rounded-full bg-canal" animate={{ opacity: [0.25, 1, 0.25] }} transition={{ repeat: Infinity, duration: 1, delay: d * 0.18 }} />
                    ))}
                  </span>
                  {t('assistant.thinking')}
                </div>
              )}
            </div>

            <form
              className="border-t border-line bg-paper px-3 pb-3 pt-3"
              onSubmit={(e) => {
                e.preventDefault()
                send(draft)
              }}
            >
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={draft}
                  maxLength={1000}
                  disabled={!enabled}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      send(draft)
                    }
                  }}
                  placeholder={t('assistant.placeholder')}
                  aria-label={t('assistant.placeholder')}
                  className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-ink outline-none placeholder:text-ink-3 focus:border-canal focus:ring-4 focus:ring-canal/15"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || chat.isPending || !enabled}
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-canal-deep text-white transition hover:bg-canal-600 disabled:opacity-40"
                  aria-label={t('assistant.send')}
                >
                  <SendHorizontal className="size-5 rtl:-scale-x-100" aria-hidden />
                </button>
              </div>
              <p className="mt-2 px-1 text-[0.72rem] leading-snug text-ink-3">
                {t('assistant.disclaimer')} {!isDemo() && t('assistant.poweredBy')}
              </p>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  )
}

// Urdu or English? Decided by which script most of the letters are in, because an Urdu answer can start with an
// English field name ("Field 1 ...") and still be an Urdu sentence.
function textDir(text) {
  const s = String(text || '')
  const urdu = (s.match(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length
  const latin = (s.match(/[A-Za-z]/g) || []).length
  return urdu > latin ? 'rtl' : 'ltr'
}

function Bubble({ role, error, dir, children }) {
  const mine = role === 'user'
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={clsx(
        'max-w-[88%] rounded-[1.25rem] px-4 py-2.5 text-[0.95rem] leading-relaxed',
        mine ? 'ms-auto rounded-ee-md bg-canal-deep text-white' : error ? 'rounded-es-md bg-bad-50 text-bad-ink' : 'rounded-es-md bg-mist text-ink-2',
      )}
    >
      {/* Each message keeps its own direction, so English stays left-to-right on the Urdu page and Urdu right-to-left on the English page. */}
      <div dir={dir}>{children}</div>
    </motion.div>
  )
}
