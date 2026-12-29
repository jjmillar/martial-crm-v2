import { isBye, podium, roundName, standings, type Draw, type Match, type Options, type Participant } from './engine'

// The draw of one category (odd/tasks/herramientas.md S3): bracket, league table or groups + bracket, results entered by
// tapping the winner, and the podium.

type Props = {
  draw: Draw
  opts: Options
  people: Map<string, Participant>
  onResult: (matchId: string, result: { winner: string | null; draw?: boolean }) => void
}

const GROUP = (i: number) => `Grupo ${String.fromCharCode(65 + i)}`

export function DrawView({ draw, opts, people, onResult }: Props) {
  const name = (id: string | null) => (id ? people.get(id)?.name ?? 'Participante eliminado' : null)
  const knockout = draw.matches.filter((m) => m.stage !== 'grupo')
  return (
    <div className="tdraw__body">
      {draw.format === 'liga' && <League draw={draw} opts={opts} name={name} onResult={onResult} />}
      {draw.format === 'grupos' && draw.groups.map((_, i) => (
        <div key={i} className="tdraw__group">
          <h5 className="tdraw__h">{GROUP(i)}</h5>
          <Table rows={standings(draw, opts, i)} name={name} label={`Tabla del ${GROUP(i)}`} qualify={draw.advance ?? opts.advance} />
          <div className="tdraw__matches">
            {draw.matches.filter((m) => m.stage === 'grupo' && m.group === i).map((m) => (
              <MatchCard key={m.id} m={m} label={`${GROUP(i)} · Fecha ${m.round}`} name={name} onResult={onResult} allowDraw />
            ))}
          </div>
        </div>
      ))}
      {draw.format !== 'liga' && knockout.length > 0 && (
        <>
          {draw.format === 'grupos' && <h5 className="tdraw__h">Eliminación</h5>}
          {draw.format === 'grupos' && !knockout.some((m) => m.a || m.b) && <p className="hint">Se arma sola cuando terminen todos los partidos de los grupos.</p>}
          <Bracket matches={knockout} name={name} onResult={onResult} />
        </>
      )}
      <Podium draw={draw} opts={opts} name={name} />
    </div>
  )
}

function League({ draw, opts, name, onResult }: { draw: Draw; opts: Options; name: (id: string | null) => string | null; onResult: Props['onResult'] }) {
  const rounds = [...new Set(draw.matches.map((m) => m.round))].sort((a, b) => a - b)
  return (
    <>
      <Table rows={standings(draw, opts)} name={name} label="Tabla de la liga" qualify={0} />
      <div className="tdraw__matches">
        {rounds.map((r) => draw.matches.filter((m) => m.round === r).map((m) => (
          <MatchCard key={m.id} m={m} label={`Fecha ${r}`} name={name} onResult={onResult} allowDraw />
        )))}
      </div>
    </>
  )
}

function Bracket({ matches, name, onResult }: { matches: Match[]; name: (id: string | null) => string | null; onResult: Props['onResult'] }) {
  const main = matches.filter((m) => m.stage === 'llave')
  const third = matches.find((m) => m.stage === 'tercer')
  const total = Math.max(...main.map((m) => m.round))
  const rounds = Array.from({ length: total }, (_, i) => i + 1)
  return (
    <div className="bracket" style={{ ['--rounds' as string]: total + (third ? 1 : 0) }}>
      {rounds.map((r) => (
        <div key={r} className="bracket__col">
          <h5 className="tdraw__h">{roundName(r, total)}</h5>
          <div className="bracket__list">
            {main.filter((m) => m.round === r).sort((a, b) => a.slot - b.slot).map((m) => (
              <MatchCard key={m.id} m={m} label={roundName(r, total)} name={name} onResult={onResult} />
            ))}
          </div>
        </div>
      ))}
      {third && (
        <div className="bracket__col">
          <h5 className="tdraw__h">3er lugar</h5>
          <div className="bracket__list"><MatchCard m={third} label="3er lugar" name={name} onResult={onResult} /></div>
        </div>
      )}
    </div>
  )
}

function MatchCard({ m, label, name, onResult, allowDraw }: { m: Match; label: string; name: (id: string | null) => string | null; onResult: Props['onResult']; allowDraw?: boolean }) {
  const a = name(m.a), b = name(m.b)
  if (isBye(m)) {
    return (
      <div className="match match--bye" role="group" aria-label={`${label}: ${a ?? b} pasa directo`}>
        <span className="match__side is-win">{a ?? b}</span>
        <span className="match__bye hint">Pasa directo</span>
      </div>
    )
  }
  const ready = Boolean(m.a && m.b)
  const side = (id: string | null, text: string | null) => {
    const won = Boolean(id) && m.winner === id
    return (
      <button type="button" className={`match__side${won ? ' is-win' : ''}${m.winner && !won ? ' is-lose' : ''}`} aria-pressed={won}
        disabled={!ready} onClick={() => onResult(m.id, { winner: won ? null : id })}>
        {text ?? 'Por definir'}
      </button>
    )
  }
  return (
    <div className={`match${m.winner || m.draw ? ' is-done' : ''}`} role="group" aria-label={`${label}: ${a ?? 'por definir'} vs ${b ?? 'por definir'}`}>
      {side(m.a, a)}
      {side(m.b, b)}
      {allowDraw && (
        <button type="button" className={`match__draw${m.draw ? ' is-on' : ''}`} aria-pressed={m.draw} disabled={!ready}
          onClick={() => onResult(m.id, m.draw ? { winner: null } : { winner: null, draw: true })}>
          Empate
        </button>
      )}
    </div>
  )
}

function Table({ rows, name, label, qualify }: { rows: ReturnType<typeof standings>; name: (id: string | null) => string | null; label: string; qualify: number }) {
  return (
    <div className="ttable-wrap">
      <table className="ttable" aria-label={label}>
        <thead>
          <tr><th scope="col">#</th><th scope="col">Participante</th><th scope="col" title="Partidos jugados">PJ</th><th scope="col" title="Ganados">G</th><th scope="col" title="Empatados">E</th><th scope="col" title="Perdidos">P</th><th scope="col" title="Puntos">Pts</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} className={i < qualify ? 'is-in' : undefined}>
              <td>{i + 1}</td><td className="ttable__name">{name(r.id)}</td><td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td><td><strong>{r.points}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Podium({ draw, opts, name }: { draw: Draw; opts: Options; name: (id: string | null) => string | null }) {
  const [first, second, third] = podium(draw, opts)
  if (!first) return null
  // Without a 3rd-place match, both semifinal losers share the 3rd place (as in most martial arts tournaments).
  let thirds = third ? [third] : []
  if (!third && draw.format !== 'liga' && !draw.matches.some((m) => m.stage === 'tercer')) {
    const ko = draw.matches.filter((m) => m.stage === 'llave')
    const top = Math.max(...ko.map((m) => m.round))
    thirds = ko.filter((m) => m.round === top - 1 && m.winner && !isBye(m)).map((m) => (m.winner === m.a ? m.b : m.a)).filter((x): x is string => Boolean(x))
  }
  const places: [string, (string | null)[]][] = [['1° lugar', [first]], ['2° lugar', [second]], ['3° lugar', thirds]]
  return (
    <ol className="podium" aria-label="Podio">
      {places.filter(([, ids]) => ids.some(Boolean)).map(([place, ids], i) => (
        <li key={place} className={`podium__place podium__place--${i + 1}`}>
          <span className="podium__n">{place}</span>
          <strong>{ids.map(name).filter(Boolean).join(' · ')}</strong>
        </li>
      ))}
    </ol>
  )
}
