import { Link } from 'react-router-dom'
import { useI18n } from '../i18n/index.jsx'

export default function NotFound() {
  const { t } = useI18n()
  return (
    <div className="flex min-h-[50vh] flex-col items-start justify-center gap-3">
      <p className="num text-6xl font-semibold text-canal">404</p>
      <h1 className="text-2xl font-semibold">{t('errors.notFound')}</h1>
      <Link to="/app" className="font-semibold text-canal-deep underline underline-offset-2">{t('common.backToDashboard')}</Link>
    </div>
  )
}
