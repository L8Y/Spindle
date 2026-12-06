export function DustMeter({ dust }: { dust: number }) {
  const pct = Math.round(dust * 100)
  const word = dust < 0.05 ? 'Spotless' : dust < 0.25 ? 'A little dusty' : dust < 0.6 ? 'Dusty' : 'Filthy'
  return (
    <div className="dust" aria-label={`Dust: ${word}`}>
      <span className="dust-label">
        Dust <b>{word}</b>
      </span>
      <span className="dust-bar">
        <i style={{ width: `${Math.max(2, pct)}%` }} />
      </span>
    </div>
  )
}
