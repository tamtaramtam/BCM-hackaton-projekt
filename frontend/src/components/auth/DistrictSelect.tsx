import { useLanguage } from '../../context/language'
import { GDANSK_DISTRICTS, OUTSIDE_GDANSK, isValidResidence } from '../../data/gdanskDistricts'

/** Wybór dzielnicy z zamkniętej listy (bez wolnego tekstu). */
export function DistrictSelect({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  // Starsze konta mogą mieć wpisany dowolny tekst — pokazujemy go, ale nie da się go zapisać.
  const { t } = useLanguage()
  const legacy = value && !isValidResidence(value) ? value : null

  return (
    <label className="field">
      <span>{t('district')}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} autoComplete="address-level3">
        <option value="">— nie podaję —</option>
        {legacy && (
          <option value={legacy} disabled>
            {legacy} (wybierz z listy)
          </option>
        )}
        <optgroup label="Gdańsk">
          {GDANSK_DISTRICTS.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </optgroup>
        <optgroup label="Poza Gdańskiem">
          {OUTSIDE_GDANSK.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  )
}
