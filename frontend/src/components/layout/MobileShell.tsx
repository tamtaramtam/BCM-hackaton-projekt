import { useState } from 'react'
import { AssistantDrawer } from '../assistant/AssistantDrawer'
import { ContextSummary } from '../context/ContextBar'
import { ProposalsFeed } from '../feed/ProposalsFeed'
import { PlanDock } from '../plan/PlanDock'
import { PlanPanel } from '../plan/PlanPanel'
import { Sheet } from '../ui/Sheet'

/** Telefon: podsumowanie wolnego czasu, lista propozycji, plan i asystent w dolnym doku. */
export function MobileShell({ onOpenAccessibility }: { onOpenAccessibility: () => void }) {
  const [planOpen, setPlanOpen] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  return (
    <>
      <ContextSummary onOpenAccessibility={onOpenAccessibility} />
      <main className="home home--mobile">
        <ProposalsFeed />
      </main>
      <PlanDock onOpenPlan={() => setPlanOpen(true)} onOpenAssistant={() => setAssistantOpen(true)} />
      <Sheet open={planOpen} onClose={() => setPlanOpen(false)} title="Twój plan" variant="bottom" size="full">
        <PlanPanel inSheet />
      </Sheet>
      <AssistantDrawer open={assistantOpen} onClose={() => setAssistantOpen(false)} />
    </>
  )
}
