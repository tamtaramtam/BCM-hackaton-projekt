import { useState } from 'react'
import { AssistantDrawer } from '../assistant/AssistantDrawer'
import { ContextBar } from '../context/ContextBar'
import { ProposalsFeed } from '../feed/ProposalsFeed'
import { PlanPanel } from '../plan/PlanPanel'

/** Komputer: pytanie o wolny czas na górze, propozycje po lewej, plan po prawej (przyklejony). */
export function DesktopShell() {
  const [assistantOpen, setAssistantOpen] = useState(false)
  return (
    <>
      <ContextBar />
      <main className="home home--desktop">
        <div className="home__feed">
          <ProposalsFeed />
        </div>
        <aside className="home__plan">
          <PlanPanel onOpenAssistant={() => setAssistantOpen(true)} />
        </aside>
      </main>
      <AssistantDrawer open={assistantOpen} onClose={() => setAssistantOpen(false)} />
    </>
  )
}
