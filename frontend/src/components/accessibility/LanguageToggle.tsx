import { useEffect, useId, useRef, useState } from 'react'
import { useLanguage } from '../../context/language'
import type { Language } from '../../context/language'

const OPTIONS: { id: Language; short: string }[] = [
  { id: 'pl', short: 'PL' },
  { id: 'en', short: 'EN' },
  { id: 'uk', short: 'UA' },
]

export function LanguageToggle({ className = '' }: { className?: string }) {
  const { language, setLanguage, t } = useLanguage()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const listId = useId()
  const current = OPTIONS.find((option) => option.id === language) ?? OPTIONS[0]

  useEffect(() => {
    if (!open) return
    function onDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className={`language-toggle ${className}`} ref={rootRef}>
      <button
        type="button"
        className="btn btn--ghost btn--compact language-toggle__btn"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listId}
        aria-label={t('language')}
        onClick={() => setOpen((value) => !value)}
      >
        {current.short}
      </button>
      {open && (
        <ul className="language-toggle__menu" id={listId} role="listbox" aria-label={t('language')}>
          {OPTIONS.map((option) => (
            <li key={option.id} role="none">
              <button
                type="button"
                role="option"
                aria-selected={option.id === language}
                className="language-toggle__option"
                onClick={() => {
                  setLanguage(option.id)
                  setOpen(false)
                }}
              >
                {option.short}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
