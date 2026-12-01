import { useLocation } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { AiChatPanel } from '../components/workspace/AiChatPanel'

type AssistantLocationState = {
  prompt?: string
}

export function AssistantPage() {
  const location = useLocation()
  const state = location.state as AssistantLocationState | null

  return (
    <Layout fillViewport>
      <main className="feature-page feature-page--assistant">
        <AiChatPanel initialPrompt={state?.prompt} hideMap />
      </main>
    </Layout>
  )
}
