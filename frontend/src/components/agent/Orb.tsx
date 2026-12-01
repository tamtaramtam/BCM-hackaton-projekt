import type { CSSProperties } from 'react'

export type AgentState = 'listening' | 'talking' | 'thinking' | null

type OrbProps = {
  className?: string
  agentState?: AgentState
  colors?: [string, string]
}

export function Orb({
  className = '',
  agentState = null,
  colors = ['#c8102e', '#d4a017'],
}: OrbProps) {
  const stateClass = agentState ? `orb--${agentState}` : 'orb--idle'

  return (
    <div
      className={`orb ${stateClass} ${className}`.trim()}
      style={
        {
          '--orb-a': colors[0],
          '--orb-b': colors[1],
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <span className="orb__core" />
      <span className="orb__glow" />
      <span className="orb__ring" />
    </div>
  )
}
