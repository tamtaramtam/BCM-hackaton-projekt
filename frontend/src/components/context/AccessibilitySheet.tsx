import { useState } from 'react'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import type { AccessibilityNeed } from '../../types/user'
import { Sheet } from '../ui/Sheet'

const MOVING: Array<{ id: AccessibilityNeed; label: string; hint: string }> = [
  { id: 'mobilnosc', label: 'Chodzę wolniej', hint: 'Krótsze dojścia, wolniejsze tempo, najwyżej jedna przesiadka.' },
  { id: 'wózek', label: 'Poruszam się na wózku', hint: 'Tylko kursy przystosowane i miejsca opisane jako dostępne.' },
  { id: 'bez_schodow', label: 'Unikam schodów', hint: 'Jak przy wolniejszym chodzeniu; preferujemy miejsca bez barier.' },
]

const COMFORT: Array<{ id: AccessibilityNeed; label: string; hint: string }> = [
  { id: 'latwy_jezyk', label: 'Prosty język', hint: 'Krótsze opisy planu i mniej punktów.' },
  { id: 'sluch', label: 'Słabiej słyszę', hint: 'Wyżej miejsca z pętlą indukcyjną lub PJM — tylko gdy podaje to źródło.' },
  { id: 'wzrok', label: 'Słabiej widzę', hint: 'Wyżej miejsca z audiodeskrypcją — tylko gdy podaje to źródło.' },
  { id: 'cisza', label: 'Wolę ciche miejsca', hint: 'Mniej koncertów i imprez.' },
]

type AccessibilitySheetProps = { open: boolean; onClose: () => void }

export function AccessibilitySheet({ open, onClose }: AccessibilitySheetProps) {
  const { profile, freeTime, saveAccessibility } = useDayPlanner()
  return (
    <Sheet open={open} onClose={onClose} title="Ułatwienia" variant="auto">
      {open && (
        <AccessibilityForm
          initialNeeds={profile.profile_skipped ? [] : profile.accessibility_needs}
          initialNoTransfers={freeTime.mobility.max_transfers === 0}
          onSave={(needs, noTransfers) => {
            saveAccessibility(needs, noTransfers)
            onClose()
          }}
        />
      )}
    </Sheet>
  )
}

function AccessibilityForm({
  initialNeeds,
  initialNoTransfers,
  onSave,
}: {
  initialNeeds: AccessibilityNeed[]
  initialNoTransfers: boolean
  onSave: (needs: AccessibilityNeed[], noTransfers: boolean) => void
}) {
  const [needs, setNeeds] = useState<Set<AccessibilityNeed>>(() => new Set(initialNeeds))
  const [noTransfers, setNoTransfers] = useState(initialNoTransfers)

  function toggle(id: AccessibilityNeed) {
    setNeeds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function renderOption(option: { id: AccessibilityNeed; label: string; hint: string }) {
    return (
      <label key={option.id} className="a11y-option">
        <input type="checkbox" checked={needs.has(option.id)} onChange={() => toggle(option.id)} />
        <span>
          <span className="a11y-option__label">{option.label}</span>
          <span className="a11y-option__hint">{option.hint}</span>
        </span>
      </label>
    )
  }

  return (
    <form
      className="a11y-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSave([...needs], noTransfers)
      }}
    >
      <p className="a11y-form__lead">
        Plan dnia i trasy dopasujemy do tych ustawień. Zapisujemy je tylko w tej przeglądarce.
      </p>
      <fieldset>
        <legend>Jak się poruszasz</legend>
        {MOVING.map(renderOption)}
        <label className="a11y-option">
          <input
            type="checkbox"
            checked={noTransfers}
            onChange={(event) => setNoTransfers(event.target.checked)}
          />
          <span>
            <span className="a11y-option__label">Bez przesiadek</span>
            <span className="a11y-option__hint">Tylko trasy jednym tramwajem lub autobusem.</span>
          </span>
        </label>
      </fieldset>
      <fieldset>
        <legend>Wygoda</legend>
        {COMFORT.map(renderOption)}
      </fieldset>
      <button type="submit" className="btn btn--primary">
        Zapisz ułatwienia
      </button>
    </form>
  )
}
