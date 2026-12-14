import clsx from 'clsx'
import { cropKind } from '../i18n/agri.js'

/** The mark: a water drop with a sprouting leaf pair. */
export function LogoMark({ className = 'size-9' }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <rect width="40" height="40" rx="12" fill="#0c4f61" />
      <path d="M20 6.5c5.2 7.1 9 12.2 9 17.1a9 9 0 0 1-18 0c0-4.9 3.8-10 9-17.1z" fill="#5fb7cc" />
      <path d="M20 32.5V20.2m0 3.6c0-3.8 3.1-5.8 6.3-5.8 0 3.8-3.1 5.8-6.3 5.8zm0-1.2c0-3.2-2.6-5-5.1-5 0 3.2 2.6 5 5.1 5z" stroke="#f3d58a" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Small line drawing of each crop. */
export function CropIcon({ crop, className = 'size-6' }) {
  const kind = cropKind(crop)
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }
  return (
    <svg viewBox="0 0 24 24" className={clsx(className)} aria-hidden>
      {kind === 'wheat' && (
        <g {...common}>
          <path d="M12 22V9" />
          <path d="M12 9c-1.6-.6-2.4-2-2.2-3.6 1.6.3 2.6 1.6 2.2 3.6zm0 0c1.6-.6 2.4-2 2.2-3.6-1.6.3-2.6 1.6-2.2 3.6z" />
          <path d="M12 13c-1.6-.6-2.4-2-2.2-3.6 1.6.3 2.6 1.6 2.2 3.6zm0 0c1.6-.6 2.4-2 2.2-3.6-1.6.3-2.6 1.6-2.2 3.6z" />
          <path d="M12 17c-1.6-.6-2.4-2-2.2-3.6 1.6.3 2.6 1.6 2.2 3.6zm0 0c1.6-.6 2.4-2 2.2-3.6-1.6.3-2.6 1.6-2.2 3.6z" />
          <path d="M12 5.4V2.5" />
        </g>
      )}
      {kind === 'rice' && (
        <g {...common}>
          <path d="M8 22c.5-6 2-10.5 5-14" />
          <path d="M13 8c2.5-1 5-.3 6.5 2" />
          <circle cx="15.2" cy="9.2" r=".9" /><circle cx="17.3" cy="10.1" r=".9" /><circle cx="18.9" cy="11.8" r=".9" /><circle cx="19.6" cy="14" r=".9" />
          <path d="M8.6 17c-2-1-3.4-3-3.6-5.4 2.3.6 3.5 2.5 3.6 5.4z" />
        </g>
      )}
      {kind === 'maize' && (
        <g {...common}>
          <path d="M12 22V3" />
          <path d="M12 12c2-.6 3.4-2.6 3.4-5 0-1.4-.4-2.4-1-3-1.6 1-2.4 3.2-2.4 5.6" />
          <path d="M12 16c-2.6-.4-5-2.4-6-5.4 2.7-.2 5 1.6 6 4" />
          <path d="M12 17.5c2.6-.2 5-1.6 6.4-4.2-2.6-.5-5 .8-6.4 3" />
        </g>
      )}
      {kind === 'sugarcane' && (
        <g {...common}>
          <path d="M10 22V4M14 22V7" />
          <path d="M9 9h2M9 14h2M9 19h2M13 12h2M13 17h2" />
          <path d="M10 6c2.5-2.5 5.5-3 8.5-2.2-1.8 2.2-5 3.3-8.5 2.2zM14 9c-2.3-2.6-5-3.3-8-2.6 1.6 2.3 4.6 3.4 8 2.6z" />
        </g>
      )}
    </svg>
  )
}
