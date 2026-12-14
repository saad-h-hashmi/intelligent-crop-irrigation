// Tables for watering history and pump commands. On phones each row becomes a small card.
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n/index.jsx'
import { StatusPill } from './ui.jsx'

const RESULT_TONE = { completed: 'good', stopped: 'warn', failed: 'bad' }
const CMD_TONE = { pending: 'neutral', sent: 'water', done: 'good', failed: 'bad', cancelled: 'neutral' }

function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-ink-3">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 pb-2 text-start text-[0.8rem] font-semibold first:ps-0">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  )
}

const td = 'border-t border-line px-3 py-3 align-middle first:ps-0'

export function EventsTable({ events = [], showField = true }) {
  const { t, fmt } = useI18n()
  const head = [t('irrigation.started'), ...(showField ? [t('common.field')] : []), t('irrigation.how'), t('irrigation.runTime'), t('irrigation.water'), t('irrigation.result')]
  return (
    <Table
      head={head}
      rows={events.map((e) => (
        <tr key={e.id}>
          <td className={td}>
            <time dateTime={e.started_at} className="tnum text-ink">
              {fmt.dateTime(e.started_at)}
            </time>
          </td>
          {showField && (
            <td className={td}>
              <Link to={`/app/fields/${e.field}`} className="font-semibold text-ink hover:text-canal-deep">
                {e.field_name}
              </Link>
            </td>
          )}
          <td className={`${td} text-ink-2`}>{t(`irrigation.source.${e.source}`)}</td>
          <td className={`${td} tnum text-ink`}>
            {e.duration_s === null || e.duration_s === undefined ? '–' : `${fmt.num(e.duration_s)} ${t('units.s')}`}
          </td>
          <td className={`${td} tnum font-semibold text-ink`}>{e.water_l === null || e.water_l === undefined ? '–' : `${fmt.num(e.water_l, 2)} ${t('units.l')}`}</td>
          <td className={td}>
            <StatusPill tone={RESULT_TONE[e.result] || 'neutral'}>{t(`irrigation.results.${e.result}`)}</StatusPill>
            {e.result === 'stopped' && e.stop_reason && (
              <span className="mt-1 block text-[0.8rem] text-ink-3">{t(`irrigation.stopReason.${e.stop_reason}`)}</span>
            )}
          </td>
        </tr>
      ))}
    />
  )
}

export function CommandsTable({ commands = [], showField = true }) {
  const { t, fmt } = useI18n()
  const head = [t('irrigation.created'), ...(showField ? [t('common.field')] : []), t('irrigation.action'), t('irrigation.runTime'), t('irrigation.by'), t('irrigation.status')]
  return (
    <Table
      head={head}
      rows={commands.map((c) => (
        <tr key={c.id}>
          <td className={td}>
            <time dateTime={c.created_at} className="tnum text-ink">
              {fmt.dateTime(c.created_at)}
            </time>
          </td>
          {showField && (
            <td className={td}>
              <Link to={`/app/fields/${c.field}`} className="font-semibold text-ink hover:text-canal-deep">
                {c.field_name}
              </Link>
            </td>
          )}
          <td className={`${td} text-ink`}>{t(`irrigation.cmdAction.${c.action}`)}</td>
          <td className={`${td} tnum text-ink`}>{c.action === 'start' && c.duration_s ? `${fmt.num(c.duration_s)} ${t('units.s')}` : '–'}</td>
          <td className={`${td} text-ink-2`}>{c.requested_by_username || t('irrigation.system')}</td>
          <td className={td}>
            <StatusPill tone={CMD_TONE[c.status] || 'neutral'}>{t(`irrigation.cmdStatus.${c.status}`)}</StatusPill>
          </td>
        </tr>
      ))}
    />
  )
}
