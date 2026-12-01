import { useModifiers } from '../../lib/dayPlanner/useModifiers'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import type { ModifierId, PlanModifier } from '../../types/dayPlan'

/** „Zmień plan jednym kliknięciem”: przełączniki wysyłane do planera jako modyfikatory. */
export function ModifierChips() {
  const { plan, actions } = useDayPlanner()
  const modifiers = useModifiers()
  const busy = plan.status === 'loading'

  function toggle(modifier: PlanModifier) {
    const on = plan.modifiers.includes(modifier.id)
    const next: ModifierId[] = on
      ? plan.modifiers.filter((id) => id !== modifier.id)
      : [...plan.modifiers, modifier.id]
    void actions.setModifiers(
      next,
      on ? `Wyłączono „${modifier.label}”` : `Plan zmieniony: ${modifier.label}`,
    )
  }

  return (
    <div className="plan-mods">
      <p className="plan-mods__label" id="plan-mods-label">
        Zmień plan
      </p>
      <div className="chip-row" role="group" aria-labelledby="plan-mods-label">
        {modifiers.map((modifier) => (
          <button
            key={modifier.id}
            type="button"
            className="chip chip--mod"
            aria-pressed={plan.modifiers.includes(modifier.id)}
            title={modifier.description}
            disabled={busy}
            onClick={() => toggle(modifier)}
          >
            {modifier.label}
          </button>
        ))}
      </div>
    </div>
  )
}
