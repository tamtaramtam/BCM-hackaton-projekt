import { useState } from 'react'
import { useLanguage } from '../../context/language'
import { useAgentSurface } from '../assistant/agentSurface'
import { ContextSummary } from '../context/ContextBar'
import { ProposalsFeed } from '../feed/ProposalsFeed'
import { PlanDock } from '../plan/PlanDock'
import { PlanPanel } from '../plan/PlanPanel'
import { Sheet } from '../ui/Sheet'

/** Telefon: podsumowanie wolnego czasu, lista propozycji, plan i asystent w dolnym doku. */
export function MobileShell({ onOpenAccessibility }: { onOpenAccessibility: () => void }) {
  const [planOpen, setPlanOpen] = useState(false)
  const { t } = useLanguage()
  const { openAsk, openDesk } = useAgentSurface()
  return (
    <>
      <ContextSummary onOpenAccessibility={onOpenAccessibility} />
      <main className="home home--mobile">
        <ProposalsFeed />
      </main>
      <PlanDock onOpenPlan={() => setPlanOpen(true)} onOpenAssistant={openDesk} onOpenAsk={openAsk} />
      <Sheet open={planOpen} onClose={() => setPlanOpen(false)} title={t('yourPlan')} variant="bottom" size="full">
        <PlanPanel
          inSheet
          onOpenAssistant={() => {
            setPlanOpen(false)
            openDesk()
          }}
        />
      </Sheet>
    </>
  )
}
