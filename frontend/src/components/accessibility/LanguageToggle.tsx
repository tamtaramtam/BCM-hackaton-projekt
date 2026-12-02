import { useLanguage } from '../../context/language'
import type { Language } from '../../context/language'

export function LanguageToggle({ className = '' }: { className?: string }) {
  const { language, setLanguage, t } = useLanguage()

  return (
    <label className={`language-toggle ${className}`}>
      <span className="sr-only">{t('language')}</span>
      <select
        value={language}
        aria-label={t('language')}
        onChange={(event) => setLanguage(event.target.value as Language)}
      >
        <option value="pl">{t('polish')}</option>
        <option value="en">{t('english')}</option>
        <option value="uk">{t('ukrainian')}</option>
      </select>
    </label>
  )
}
