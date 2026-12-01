/** Lekki renderer: zwykły tekst + **pogrubienie** i proste listy. */
export function Response({ children }: { children: string }) {
  const blocks = children.split(/\n{2,}/)

  return (
    <div className="agent-response">
      {blocks.map((block, blockIndex) => {
        const lines = block.split('\n')
        const isList = lines.every((line) => /^\d+\.\s|[-*]\s/.test(line.trim()) || line.trim() === '')

        if (isList) {
          return (
            <ol key={blockIndex} className="agent-response__list">
              {lines
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line, lineIndex) => (
                  <li key={lineIndex}>{renderInline(line.replace(/^\d+\.\s|^[-*]\s/, ''))}</li>
                ))}
            </ol>
          )
        }

        return (
          <p key={blockIndex} className="agent-response__p">
            {lines.map((line, lineIndex) => (
              <span key={lineIndex}>
                {lineIndex > 0 && <br />}
                {renderInline(line)}
              </span>
            ))}
          </p>
        )
      })}
    </div>
  )
}

function renderInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>
    }
    return <span key={index}>{part}</span>
  })
}
