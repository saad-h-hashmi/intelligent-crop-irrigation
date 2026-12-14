import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from 'framer-motion'
import { CloudRain, Cpu, Droplets, Gauge, Leaf, MessageCircleQuestion, Sprout, Timer, Waves } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { useAuth } from '../lib/auth.jsx'
import { DEMO_ENABLED } from '../lib/api.js'
import Twin from '../components/Twin.jsx'
import { LanguageToggle } from '../components/Layout.jsx'
import { LogoMark } from '../components/brand.jsx'
import { Button } from '../components/ui.jsx'

// sample crops for the story (this page is public: no farmer data here)
const STORY_POTS = [
  { kind: 'wheat', moisture: 62, growth: 1, ripe: 0.7 },
  { kind: 'rice', moisture: 88, growth: 1, ripe: 0.6 },
  { kind: 'sugarcane', moisture: 47, growth: 0.72, ripe: 0.6 },
]

function Glass({ dark, className, children }) {
  return (
    <div
      className={clsx(
        'rounded-[2rem] p-7 backdrop-blur-xl sm:p-9',
        dark ? 'bg-night/55 text-white ring-1 ring-white/10' : 'bg-white/80 text-ink ring-1 ring-white/70 shadow-[0_30px_80px_-40px_rgb(8_48_59/0.6)]',
        className,
      )}
    >
      {children}
    </div>
  )
}

function Step({ n, title, text, dark, children, icon: Icon }) {
  const reduce = useReducedMotion()
  return (
    <section className="flex min-h-[120svh] items-center px-4 sm:px-8 lg:px-14">
      <motion.div
        className="w-full max-w-xl"
        initial={reduce ? false : { opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ amount: 0.5 }}
        transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
      >
        <Glass dark={dark}>
          <div className="mb-5 flex items-center gap-4">
            <span className={clsx('num flex size-14 items-center justify-center rounded-2xl text-2xl font-semibold', dark ? 'bg-white/10 text-wheat-100' : 'bg-canal-50 text-canal-deep')}>{n}</span>
            <Icon className={clsx('size-6', dark ? 'text-canal-200' : 'text-canal')} aria-hidden />
          </div>
          <h2 className="text-[2.2rem] font-semibold sm:text-[2.8rem]">{title}</h2>
          <p className={clsx('mt-4 text-[1.08rem] leading-relaxed', dark ? 'text-white/80' : 'text-ink-2')}>{text}</p>
          {children}
        </Glass>
      </motion.div>
    </section>
  )
}

export default function Landing() {
  const { t } = useI18n()
  const { status, startDemo } = useAuth()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const container = useRef(null)
  const { scrollYProgress } = useScroll({ target: container, offset: ['start start', 'end end'] })
  const [watering, setWatering] = useState(false)
  useMotionValueEvent(scrollYProgress, 'change', (v) => setWatering(v > 0.5 && v < 0.74))

  const pots = STORY_POTS.map((p, i) => ({ ...p, active: watering && i === 0 }))
  const signedIn = status === 'signedIn'
  const title = t('landing.heroTitle')

  const openDemo = async () => {
    await startDemo()
    navigate('/app')
  }

  return (
    <div ref={container} className="relative bg-night">
      <div className="fixed inset-0">
        <Twin mode="landing" pots={pots} tank={{ level: 72, low: 25, critical: 10 }} progress={scrollYProgress} className="h-full w-full" />
      </div>

      <header className="fixed inset-x-0 top-0 z-30 px-3 pt-3 sm:px-6 sm:pt-5">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-3 rounded-full bg-night/45 py-2 pe-2 ps-3 text-white ring-1 ring-white/10 backdrop-blur-xl">
          <Link to="/" className="flex items-center gap-2.5">
            <LogoMark className="size-8" />
            <span className="hidden max-w-[13rem] font-display text-[0.95rem] font-semibold leading-tight sm:block">{t('app.name')}</span>
          </Link>
          <div className="flex items-center gap-2">
            <LanguageToggle dark />
            <Button size="sm" variant="secondary" className="!border-white/20 !bg-white !text-night" onClick={() => navigate(signedIn ? '/app' : '/login')}>
              {signedIn ? t('landing.openDashboard') : t('common.signIn')}
            </Button>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* hero */}
        <section className="relative flex min-h-[120svh] items-center px-4 pt-24 sm:px-8 lg:px-14">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-night/75 via-night/35 to-transparent rtl:bg-gradient-to-l" aria-hidden />
          <div className="relative max-w-3xl text-white">
            <h1 className="text-[2.7rem] font-semibold leading-[1.02] tracking-[-0.03em] [text-shadow:0_2px_30px_rgb(5_13_22/0.5)] sm:text-[4.2rem] lg:text-[5.1rem]">
              {reduce
                ? title
                : title.split(' ').map((word, i) => (
                    <motion.span
                      key={i}
                      className="inline-block"
                      initial={{ opacity: 0, y: 28, filter: 'blur(8px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      transition={{ duration: 0.8, delay: 0.15 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
                    >
                      {word}&nbsp;
                    </motion.span>
                  ))}
            </h1>
            <motion.p
              className="mt-6 max-w-xl text-[1.1rem] leading-relaxed text-white/80 sm:text-[1.2rem]"
              initial={reduce ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.75 }}
            >
              {t('landing.heroText')}
            </motion.p>
            <motion.div className="mt-9 flex flex-wrap items-center gap-3" initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.95 }}>
              <Button size="lg" className="!bg-white !text-night shadow-[0_18px_40px_-16px_rgb(95_183_204/0.9)] hover:!bg-canal-50" onClick={() => navigate(signedIn ? '/app' : '/login')}>
                {signedIn ? t('landing.openDashboard') : t('common.signIn')}
              </Button>
              <Button size="lg" variant="ghost" className="!text-white hover:!bg-white/10" onClick={() => window.scrollTo({ top: window.innerHeight * 1.15, behavior: reduce ? 'auto' : 'smooth' })}>
                {t('landing.howItWorks')}
              </Button>
            </motion.div>
            <p className="mt-6 flex items-center gap-2 text-sm text-white/65">
              <Cpu className="size-4" aria-hidden /> {t('landing.heroNote')}
            </p>
            <div className="mt-16 flex items-center gap-3 text-sm text-white/60" aria-hidden>
              <span className="relative block h-10 w-6 rounded-full border border-white/40">
                <motion.span className="absolute start-1/2 top-2 block h-2 w-1 -translate-x-1/2 rounded-full bg-white/80 rtl:translate-x-1/2" animate={reduce ? {} : { y: [0, 12, 0], opacity: [1, 0.2, 1] }} transition={{ repeat: Infinity, duration: 1.8 }} />
              </span>
              {t('landing.scrollHint')}
            </div>
          </div>
        </section>

        <Step n="1" title={t('landing.step1Title')} text={t('landing.step1Text')} dark icon={Gauge}>
          <ul className="mt-6 grid grid-cols-1 gap-2.5">
            {t('landing.step1Facts').map((f, i) => {
              const Icon = [Sprout, Waves, Timer][i]
              return (
                <li key={f} className="flex items-center gap-3 text-white/85">
                  <Icon className="size-5 text-canal-200" aria-hidden /> {f}
                </li>
              )
            })}
          </ul>
        </Step>

        <Step n="2" title={t('landing.step2Title')} text={t('landing.step2Text')} dark icon={Cpu}>
          <div className="mt-6 space-y-3">
            <p className="flex items-start gap-3 rounded-2xl bg-white/10 px-4 py-3 text-white/90 ring-1 ring-white/10">
              <Leaf className="mt-1 size-5 shrink-0 text-wheat-100" aria-hidden /> {t('landing.step2Rule')}
            </p>
            <p className="flex items-start gap-3 rounded-2xl bg-white/10 px-4 py-3 text-white/90 ring-1 ring-white/10">
              <CloudRain className="mt-1 size-5 shrink-0 text-canal-200" aria-hidden /> {t('landing.step2Rain')}
            </p>
          </div>
        </Step>

        <Step n="3" title={t('landing.step3Title')} text={t('landing.step3Text')} icon={Droplets}>
          <p className="mt-6 flex items-start gap-3 rounded-2xl bg-canal-50 px-4 py-3 text-canal-deep">
            <Droplets className="mt-1 size-5 shrink-0" aria-hidden /> <span className="num">{t('landing.step3Example')}</span>
          </p>
        </Step>

        <Step n="4" title={t('landing.step4Title')} text={t('landing.step4Text')} icon={Sprout}>
          <p className="mt-6 text-sm text-ink-3">{t('landing.step4Source')}</p>
        </Step>

        {/* the end: assistant and sign in */}
        <section className="flex min-h-[120svh] flex-col justify-center gap-6 px-4 pb-10 sm:px-8 lg:px-14">
          <div className="grid grid-cols-1 w-full max-w-[1100px] gap-6 lg:grid-cols-2">
            <Glass>
              <MessageCircleQuestion className="size-7 text-canal" aria-hidden />
              <h2 className="mt-4 text-[2rem] font-semibold">{t('landing.assistantTitle')}</h2>
              <p className="mt-3 text-[1.05rem] leading-relaxed text-ink-2">{t('landing.assistantText')}</p>
              <div className="mt-6 space-y-2.5" aria-hidden>
                <p className="ms-auto w-fit max-w-[85%] rounded-[1.1rem] rounded-ee-md bg-canal-deep px-4 py-2 text-white">{t('assistant.suggestions.0')}</p>
                <p lang="ur" dir="rtl" className="me-auto w-fit max-w-[85%] rounded-[1.1rem] rounded-es-md bg-mist px-4 py-2 font-urdu leading-[2] text-ink-2">
                  کیا اگلے 24 گھنٹوں میں بارش متوقع ہے؟
                </p>
              </div>
            </Glass>
            <Glass>
              <h2 className="text-[2rem] font-semibold">{t('landing.ctaTitle')}</h2>
              <p className="mt-3 text-[1.05rem] leading-relaxed text-ink-2">{t('landing.ctaText')}</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Button size="lg" onClick={() => navigate(signedIn ? '/app' : '/login')}>
                  {signedIn ? t('landing.openDashboard') : t('common.signIn')}
                </Button>
                {DEMO_ENABLED && !signedIn && (
                  <Button size="lg" variant="secondary" onClick={openDemo}>
                    {t('common.tryDemo')}
                  </Button>
                )}
              </div>
            </Glass>
          </div>
          <footer className="max-w-[1100px] rounded-2xl bg-white/70 px-5 py-4 text-sm text-ink-2 backdrop-blur">
            <p>{t('app.fullName')}</p>
            <p className="mt-1 text-ink-3">
              {t('app.university')} {t('landing.credits')}
            </p>
          </footer>
        </section>
      </main>
    </div>
  )
}
