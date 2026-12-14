// Alerts: every notification by day, newest first. Filter to unread, mark one or all as read.
import { useState } from 'react'
import { BellOff, CheckCheck } from 'lucide-react'
import { useI18n } from '../i18n/index.jsx'
import { useByDay } from '../lib/byDay.js'
import { useNotificationActions, useNotifications, useUnreadCount } from '../lib/queries.js'
import { AlertItem } from '../components/rows.jsx'
import { Button, Empty, ErrorBox, Loading, PageHeader, Panel, Reveal, Segmented, useToast } from '../components/ui.jsx'

export default function Alerts() {
  const { t } = useI18n()
  const toast = useToast()
  const [unread, setUnread] = useState(false)
  const notes = useNotifications({ unread: unread ? 1 : undefined, limit: 200 })
  const count = useUnreadCount()
  const { readAll } = useNotificationActions()
  const days = useByDay(notes.data || [], 'created_at')
  const unreadCount = count.data?.unread ?? 0

  const markAll = async () => {
    try {
      await readAll.mutateAsync()
      toast(t('alertsPage.allRead'))
    } catch {
      toast(t('errors.generic'), 'bad')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t('nav.alerts')} text={t('alertsPage.text')}>
        <Button variant="secondary" icon={CheckCheck} onClick={markAll} loading={readAll.isPending} disabled={!unreadCount}>
          {t('alerts.markAllRead')}
        </Button>
      </PageHeader>

      <Panel bodyClass="pt-5">
        <div className="mb-5">
          <Segmented
            label="alerts-filter"
            value={unread ? 'unread' : 'all'}
            onChange={(v) => setUnread(v === 'unread')}
            options={[
              { value: 'all', label: t('alerts.all') },
              { value: 'unread', label: unreadCount ? `${t('alerts.unreadOnly')} (${unreadCount})` : t('alerts.unreadOnly') },
            ]}
          />
        </div>
        {notes.isLoading ? (
          <Loading />
        ) : notes.error ? (
          <ErrorBox error={notes.error} onRetry={notes.refetch} />
        ) : days.length ? (
          <div className="space-y-6">
            {days.map((g, i) => (
              <Reveal key={g.key} delay={Math.min(i, 4) * 0.04}>
                <section>
                  <h3 className="mb-2 text-[0.8rem] font-semibold text-ink-3">{g.label}</h3>
                  <ul className="divide-y divide-line rounded-2xl border border-line px-4 py-3 sm:px-5">
                    {g.items.map((n) => (
                      <AlertItem key={n.id} n={n} />
                    ))}
                  </ul>
                </section>
              </Reveal>
            ))}
          </div>
        ) : (
          <Empty icon={BellOff}>{unread ? t('alertsPage.noneUnread') : t('alerts.none')}</Empty>
        )}
      </Panel>
    </div>
  )
}
