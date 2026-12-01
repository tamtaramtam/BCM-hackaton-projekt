import type { ReactNode } from 'react'

type MessageProps = {
  from: 'user' | 'assistant'
  children: ReactNode
}

export function Message({ from, children }: MessageProps) {
  return <div className={`agent-message agent-message--${from}`}>{children}</div>
}

export function MessageContent({ children }: { children: ReactNode }) {
  return <div className="agent-message__content">{children}</div>
}
