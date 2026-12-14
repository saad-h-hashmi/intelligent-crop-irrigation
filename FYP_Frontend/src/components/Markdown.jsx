// A tiny, safe renderer for the assistant's answers: paragraphs, bullet and numbered lists, **bold**.
// Text is turned into React elements (never inserted as HTML), so an answer can't inject markup.

function inline(text, keyBase) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={`${keyBase}-${i}`} className="font-semibold text-ink">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part.replace(/\*(\S[^*]*\S)\*/g, '$1')
    ),
  )
}

export default function Markdown({ text }) {
  const blocks = []
  let list = null
  const lines = String(text || '').replace(/\r/g, '').split('\n')
  const flush = () => {
    if (list) blocks.push(list)
    list = null
  }
  lines.forEach((raw, i) => {
    const line = raw.trim()
    const bullet = line.match(/^[-*•]\s+(.*)$/)
    const numbered = line.match(/^(\d+)[.)]\s+(.*)$/)
    if (bullet || numbered) {
      const type = bullet ? 'ul' : 'ol'
      if (!list || list.type !== type) {
        flush()
        list = { type, items: [] }
      }
      list.items.push(bullet ? bullet[1] : numbered[2])
      return
    }
    flush()
    if (!line) return
    const heading = line.match(/^#{1,4}\s+(.*)$/)
    blocks.push({ type: heading ? 'h' : 'p', text: heading ? heading[1] : line, key: i })
  })
  flush()

  return (
    <div className="space-y-2">
      {blocks.map((b, i) => {
        if (b.type === 'ul' || b.type === 'ol') {
          const Tag = b.type
          return (
            <Tag key={i} className={b.type === 'ul' ? 'list-disc space-y-1 ps-5' : 'list-decimal space-y-1 ps-5'}>
              {b.items.map((it, j) => (
                <li key={j}>{inline(it, `${i}-${j}`)}</li>
              ))}
            </Tag>
          )
        }
        if (b.type === 'h') return <p key={i} className="font-semibold text-ink">{inline(b.text, i)}</p>
        return <p key={i}>{inline(b.text, i)}</p>
      })}
    </div>
  )
}
