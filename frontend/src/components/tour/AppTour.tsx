import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { useLanguage } from '../../context/language'
import { TOUR_STEPS, markTourSeen, type TourStep } from '../../lib/appTour'
import { cancelSpeech, speak } from '../../lib/speak'

type Rect = { top: number; left: number; width: number; height: number }

const PAD = 8

function measure(selector: string): Rect | null {
  const el = document.querySelector(selector)
  if (!(el instanceof HTMLElement)) return null
  const r = el.getBoundingClientRect()
  if (r.width < 2 && r.height < 2) return null
  return {
    top: Math.max(0, r.top - PAD),
    left: Math.max(0, r.left - PAD),
    width: Math.min(window.innerWidth - 8, r.width + PAD * 2),
    height: Math.min(window.innerHeight - 8, r.height + PAD * 2),
  }
}

function placeCard(spot: Rect): { top: number; left: number } {
  const cardW = Math.min(352, window.innerWidth - 24)
  const cardH = 200
  const gap = 14
  let top = spot.top + spot.height + gap
  let left = Math.min(Math.max(12, spot.left), window.innerWidth - cardW - 12)

  if (top + cardH > window.innerHeight - 12) {
    top = Math.max(12, spot.top - cardH - gap)
  }
  if (top < 12) top = 12
  return { top, left }
}

type AppTourProps = {
  userId: string
  open: boolean
  onClose: () => void
}

/** Krótki spotlight-tour z narracją głosową po pierwszym logowaniu. */
export function AppTour({ userId, open, onClose }: AppTourProps) {
  const { t, language } = useLanguage()
  const [index, setIndex] = useState(0)
  const [spot, setSpot] = useState<Rect | null>(null)

  const step: TourStep | undefined = TOUR_STEPS[index]
  const total = TOUR_STEPS.length
  const isLast = index >= total - 1

  const finish = useCallback(() => {
    cancelSpeech()
    markTourSeen(userId)
    onClose()
  }, [onClose, userId])

  const refresh = useCallback(() => {
    if (!step) return
    const next = measure(step.target)
    setSpot(next)
  }, [step])

  useEffect(() => {
    if (!open) {
      setIndex(0)
      setSpot(null)
      cancelSpeech()
      return
    }
    setIndex(0)
  }, [open])

  useLayoutEffect(() => {
    if (!open || !step) return
    const el = document.querySelector(step.target)
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
    }
    const t1 = window.setTimeout(refresh, 60)
    const t2 = window.setTimeout(refresh, 320)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [open, step, refresh])

  // Narracja na każdy krok; po dokończeniu mowy — automatycznie Dalej (demo).
  useEffect(() => {
    if (!open || !step) return
    let cancelled = false
    const stepIndex = index
    const title = t(step.titleKey)
    const body = t(step.bodyKey)

    void (async () => {
      await speak(`${title}. ${body}`, language)
      if (cancelled) return
      if (stepIndex >= TOUR_STEPS.length - 1) {
        finish()
        return
      }
      setIndex((current) => (current === stepIndex ? current + 1 : current))
    })()

    return () => {
      cancelled = true
      cancelSpeech()
    }
    // celowo bez `t` — niestabilna referencja ucinała mowę przy re-renderze
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index, language, finish])

  useEffect(() => {
    if (!open) return
    const onResize = () => refresh()
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onResize, true)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onResize, true)
    }
  }, [open, refresh])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        finish()
      } else if (event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault()
        if (isLast) finish()
        else setIndex((i) => Math.min(total - 1, i + 1))
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setIndex((i) => Math.max(0, i - 1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, finish, isLast, total])

  if (!open || !step) return null

  const cardPos = spot ? placeCard(spot) : { top: 24, left: 24 }

  return (
    <div className="tour-root" role="dialog" aria-modal="true" aria-labelledby="tour-card-title">
      <div
        className="tour-spotlight"
        style={
          spot
            ? {
                top: spot.top,
                left: spot.left,
                width: spot.width,
                height: spot.height,
              }
            : {
                top: 0,
                left: 0,
                width: '100vw',
                height: '100vh',
                borderRadius: 0,
              }
        }
        aria-hidden="true"
      />

      <div className="tour-card" style={{ top: cardPos.top, left: cardPos.left }}>
        <p className="tour-card__meta">{t('tourStepOf', { current: index + 1, total })}</p>
        <h2 id="tour-card-title" className="tour-card__title">
          {t(step.titleKey)}
        </h2>
        <p className="tour-card__body">{t(step.bodyKey)}</p>
        <div className="tour-card__actions">
          <button type="button" className="link-button" onClick={finish}>
            {t('tourSkip')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              if (isLast) finish()
              else setIndex((i) => i + 1)
            }}
          >
            {isLast ? t('tourDone') : t('tourNext')}
          </button>
        </div>
      </div>
    </div>
  )
}
