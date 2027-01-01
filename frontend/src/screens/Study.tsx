import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronDown, Code2, ExternalLink, FileDown, FileText, MoreHorizontal, Pencil, Trash2, X } from 'lucide-react'
import { api, many, num, pct, type MethodId, type Result, type Study as Info } from '../api'
import { Box, Key, Name, Small, Switch, Theme } from '../parts/bits'
import { Balance, Ruler, Strips } from '../parts/charts'
import Proof from '../parts/Proof'
import { returns, type View } from '../parts/scenes'
import Stage from '../parts/Stage'
import { useApp } from '../ctx'

const VIEWS: [View, string][] = [['all', 'All'], ['signal', 'Signal'], ['stable', 'Stability'], ['agree', 'Agreement'], ['values', 'Values']]
const SAYS: Record<View, (u: string) => string> = {
  all: (u) => `The strongest ${u} are in the centre. The colour is the class in which one is highest.`, signal: (u) => `Further up is more certain, further right is a larger difference. ${u[0].toUpperCase() + u.slice(1)} below the line are not significant.`,
  stable: () => 'How often was it chosen again, each time on other samples? The bottom row never was.', agree: () => 'How many of the six methods chose it in at least half of the splits?', values: () => 'The chosen ones in every sample. Good ones pull the colours apart.',
}

function Menu({ label, face, children }: { label: string; face: React.ReactNode; children: React.ReactNode }) {
  return <details className="menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.open = false }} onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.open = false }}><summary aria-label={label}>{face}</summary><div onClick={(e) => { const d = e.currentTarget.closest('details'); if (d) d.open = false }}>{children}</div></details>
}

function Feature({ id, r, at, unit, method, size, onClose }: { id: string; r: Result; at: number; unit: string; method: MethodId; size: number; onClose: () => void }) {
  const [v, setV] = useState<{ at: number; y: number[]; values: number[][] } | null>(null)
  useEffect(() => { const stop = new AbortController(); api.values(id, [at], stop.signal).then((x) => setV({ at, ...x }), () => undefined); return () => stop.abort() }, [id, at])
  const back = useMemo(() => r.methods.map((m) => ({ id: m.id, name: m.name, v: returns(r, m.id, size)[at] })), [r, size, at]), rank = useMemo(() => r.log_p.reduce((a, p) => a + (p > r.log_p[at] ? 1 : 0), 1), [r, at]), f = r.final.find((x) => x.at === at)
  return (
    <div className="feature"><header><div><h2>{r.names[at]}</h2><p><i className={`cls c${r.high[at]}`} />Highest in {r.classes[r.high[at]][0]}</p></div><button type="button" className="icon" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
      {v?.at === at ? <Strips y={v.y} v={v.values[0]} classes={r.classes.map((c) => c[0])} /> : <div className="strips wait" />}
      <dl className="stats"><div><dt>Rank by p-value</dt><dd>{num(rank)}</dd></div><div><dt>p-value</dt><dd>{r.log_p[at] >= 300 ? <>under 10<sup>−300</sup></> : <Small v={10 ** -r.log_p[at]} />}</dd></div><div><dt>Effect</dt><dd>{r.effect[at].toFixed(2)} SD</dd></div></dl>
      <h3>Chosen again, in lists of {size}</h3><ul className="bars">{back.map((b) => <li key={b.id} className={b.id === method ? 'on' : ''}><span>{b.name}</span><i><u style={{ width: `${b.v * 100}%` }} /></i><b>{Math.round(b.v * 100)}%</b></li>)}</ul>
      {f && f.like.length > 0 && <><h3>Moves together with</h3><p className="chips">{f.like.map(([n, c]) => <span key={n}>{n}<small>{c.toFixed(2)}</small></span>)}</p><p className="small">If {r.names[at]} is missing in another table, one of these can probably stand in.</p></>}
      {unit === 'genes' && !/^LOC|\|/.test(r.names[at]) && <a className="text" href={`https://www.ncbi.nlm.nih.gov/gene/?term=${encodeURIComponent(`${r.names[at]}[sym] AND human[orgn]`)}`} target="_blank" rel="noreferrer">What is known about {r.names[at]}<ExternalLink size={14} aria-hidden /></a>}</div>
  )
}

export default function Study() {
  const { id = '' } = useParams(), { dark, say } = useApp(), go = useNavigate()
  const [s, setS] = useState<Info | null>(null), [r, setR] = useState<Result | null>(null), [all, setAll] = useState<Info[]>([]), [error, setError] = useState(''), [view, setView] = useState<View>('all'), [method, setMethod] = useState<MethodId>('vote'), [size, setSize] = useState(12), [picked, setPicked] = useState<number | null>(null), [side, setSide] = useState<'list' | 'proof' | 'methods'>('list'), [box, setBox] = useState<'' | 'name' | 'delete'>(''), [name, setName] = useState('')
  useEffect(() => {
    let live = true, t = 0; setS(null); setR(null); setError(''); setPicked(null); setView('all'); setSide('list')
    const look = () => api.study(id).then((x) => { if (!live) return; setS(x); document.title = `${x.name} | GeneSift`; if (x.state === 'running') t = window.setTimeout(look, 900); else if (x.state === 'done') api.result(id).then((y) => { if (live) { setMethod(y.advice.method); setSize(y.advice.size); setR(y) } }, (e: Error) => setError(e.message)) }, (e: Error) => { if (live) setError(e.message) })
    look(); api.studies().then((v) => { if (live) setAll(v) }, () => undefined); return () => { live = false; clearTimeout(t) }
  }, [id])
  const back = useMemo(() => (r ? returns(r, method, size) : null), [r, method, size])
  if (error) return <div className="blank"><Name /><h1>This study cannot be opened</h1><p>{error}</p><Link to="/" className="btn">Back to the studies</Link></div>
  if (!s) return <div className="blank"><p role="status">Opening the study…</p></div>
  const remove = async () => { try { await api.remove(id); go('/#studies'); say('Study deleted') } catch (e) { say((e as Error).message) } }
  const boxes = <>{box === 'delete' && <Box title="Delete this study?" onClose={() => setBox('')}><p>“{s.name}”, its table and its results are removed from this computer. This cannot be undone.</p><button type="button" className="btn danger" onClick={() => void remove()}>Delete study</button></Box>}{box === 'name' && <Box title="Rename" onClose={() => setBox('')}><form onSubmit={(e) => { e.preventDefault(); api.rename(id, name).then((x) => { setS({ ...s, name: x.name }); setBox('') }, (x: Error) => say(x.message)) }}><label>Name<input value={name} maxLength={80} required onChange={(e) => setName(e.target.value)} /></label><button className="btn">Save name</button></form></Box>}</>
  if (s.state === 'failed') return <div className="blank"><Name /><h1>{s.name} did not finish</h1><p>{s.step}</p><div className="row"><Link to="/new" className="btn">Start again</Link><button type="button" className="btn line" onClick={() => setBox('delete')}>Delete</button></div>{boxes}</div>
  if (s.state === 'running' || !r) return <div className="blank working"><Name /><Sieve p={s.progress ?? 100} /><h1>{s.state === 'running' ? `Sifting ${s.name}` : 'Opening the study'}</h1><p role="status">{s.step ?? ''}</p>{s.state === 'running' && <><progress max={100} value={s.progress} aria-label="Progress" /><small>You can close this page. The work goes on, and the study waits on the front page.</small></>}</div>
  const m = r.methods.find((x) => x.id === method)!, j = r.sizes.indexOf(size), adv = method === r.advice.method && size === r.advice.size, list = m.order.slice(0, size), q = `method=${method}&size=${size}`
  return (
    <div className="study">
      <header className="top"><Name size={28} /><Menu label="Switch study" face={<><b>{s.name}</b><ChevronDown size={16} aria-hidden /></>}>{all.map((x) => <Link key={x.id} to={`/s/${x.id}`} className={x.id === id ? 'on' : ''}><b>{x.name}</b><small>{x.about}</small></Link>)}<Link to="/new"><b>New study</b></Link></Menu><p className="meta">{many(r.samples, 'sample')}, {num(r.features)} {s.unit}</p>
        <div><a className="btn line" href={`/api/studies/${id}/list.csv?${q}`} download><FileDown size={16} aria-hidden /><span>List</span></a><a className="btn line" href={`/api/studies/${id}/pipeline.py?${q}`} download><Code2 size={16} aria-hidden /><span>Python</span></a><Link className="btn" to={`/s/${id}/report`}><FileText size={16} aria-hidden /><span>Report</span></Link><Theme />{!s.ready && <Menu label="More" face={<MoreHorizontal size={18} />}><button type="button" onClick={() => { setName(s.name); setBox('name') }}><Pencil size={15} aria-hidden />Rename</button><button type="button" onClick={() => setBox('delete')}><Trash2 size={15} aria-hidden />Delete</button></Menu>}</div></header>
      <main>
        <section className="figure" aria-label="Figure"><div className="figure-head"><Switch label="View" value={view} options={VIEWS} onChange={setView} /><p>{SAYS[view](s.unit)}</p></div><div className="figure-stage"><Stage id={id} r={r} view={view} method={method} size={size} dark={dark} picked={picked} onPick={setPicked} unit={s.unit} pad={view === 'all' ? [18, 40, 14, 40] : view === 'values' ? [14, 24, 52, 118] : [34, 34, 54, 70]} label={`${VIEWS.find((v) => v[0] === view)![1]} of ${num(r.features)} ${s.unit}`} /></div><Key classes={r.classes.map((c) => `${c[0]} (${c[1]})`)} /></section>
        <aside aria-label="Evidence">{picked !== null ? <Feature id={id} r={r} at={picked} unit={s.unit} method={method} size={size} onClose={() => setPicked(null)} /> : <>
          <div className="headline"><p>{adv ? 'Recommended list' : 'Your choice'}</p><h1>{size} {size === 1 ? s.unit.slice(0, -1) : s.unit}<span>by {m.name}</span></h1><dl><div><dt>Balanced accuracy</dt><dd>{pct(m.score[j])}</dd></div><div><dt>Stability</dt><dd>{m.stable[j][0].toFixed(2)}</dd></div><div><dt>With all {s.unit}</dt><dd>{pct(r.full.score)}</dd></div></dl>{!adv && <button type="button" className="text" onClick={() => { setMethod(r.advice.method); setSize(r.advice.size) }}>Back to the recommended list</button>}</div>
          <Switch label="Evidence" value={side} options={[['list', 'List'], ['proof', 'Proof'], ['methods', 'Methods']]} onChange={setSide} />
          {side === 'list' && <ol className="genes">{list.map((i, k) => <li key={i}><button type="button" onClick={() => setPicked(i)}><small>{k + 1}</small><i className={`cls c${r.high[i]}`} /><b>{r.names[i]}</b>{r.truth && <em className={r.truth.real.includes(i) ? 'real' : 'fake'}>{r.truth.real.includes(i) ? 'real' : 'not real'}</em>}<span className="bar" title="Returned in the splits"><u style={{ width: `${back![i] * 100}%` }} /></span><span>{Math.round(back![i] * 100)}%</span></button></li>)}</ol>}
          {side === 'proof' && <Proof r={r} unit={s.unit} adv={adv} />}
          {side === 'methods' && <div className="compare"><Balance r={r} size={size} method={method} onMethod={setMethod} /><table><thead><tr><th>Method</th><th>Score</th><th>Stability</th>{r.truth && <th>Real</th>}</tr></thead><tbody>{[...r.methods].sort((a, b) => b.score[j] - a.score[j]).map((x) => <tr key={x.id} className={x.id === method ? 'on' : ''}><th scope="row"><button type="button" onClick={() => setMethod(x.id)}>{x.name}</button></th><td>{pct(x.score[j])}<small>±{(x.error[j] * 100).toFixed(1)}</small></td><td>{x.stable[j][0].toFixed(2)}</td>{r.truth && <td>{r.truth.found[x.id][j]} of {size}</td>}</tr>)}</tbody></table><p className="small">The ± is the standard error, corrected for overlapping splits. Press a method to see its list everywhere on this page.</p></div>}</>}</aside>
        <section className="dock" aria-label="Number of features"><p><b>How many {s.unit}?</b>Drag the line. The dashed line is the score with all {num(r.features)}.</p><Ruler r={r} method={method} size={size} onSize={setSize} onMethod={setMethod} /></section>
      </main>{boxes}
    </div>
  )
}

/** Dots fall through while the study runs. */
function Sieve({ p }: { p: number }) { const n = 420; return <svg className="sieve" viewBox="-110 -110 220 220" aria-hidden>{Array.from({ length: n }, (_, i) => { const d = 5 * Math.sqrt(i + 0.5), a = i * 2.399963, on = i < 12, gone = !on && i > 12 + (n - 12) * (1 - p / 100); return <circle key={i} cx={d * Math.cos(a)} cy={d * Math.sin(a)} r={on ? 4 : 1.9} className={`c${i % 3} ${gone ? 'gone' : ''}`} /> })}</svg> }
