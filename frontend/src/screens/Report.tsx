import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Printer } from 'lucide-react'
import { api, num, pct, type Result, type Study } from '../api'
import { Name, Small } from '../parts/bits'
import { Balance, Ruler, Trap } from '../parts/charts'
import { claims } from '../parts/Proof'

export default function Report() {
  const { id = '' } = useParams(), [s, setS] = useState<Study | null>(null), [r, setR] = useState<Result | null>(null), [error, setError] = useState(''), [day] = useState(() => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
  useEffect(() => { Promise.all([api.study(id), api.result(id)]).then(([a, b]) => { setS(a); setR(b); document.title = `${a.name}, report` }, (e: Error) => setError(e.message)) }, [id])
  if (error || !s || !r) return <div className="blank"><p role="status">{error || 'Writing the report…'}</p>{error && <Link to="/" className="btn">Back</Link>}</div>
  const a = r.advice, j = r.sizes.indexOf(a.size), m = r.methods.find((x) => x.id === a.method)!, c = claims(r, s.unit)
  return (
    <div className="report"><div className="report-bar"><Link to={`/s/${id}`} className="text">Back to the study</Link><button type="button" className="btn" onClick={() => window.print()}><Printer size={16} aria-hidden />Print or save as PDF</button></div>
      <article><header><div><h1>{s.name}</h1><p>Feature selection report, {day}</p></div><Name size={26} /></header>
        <section><h2>{a.size} of {num(r.features)} {s.unit}</h2><p>{a.name} chose {a.size} {s.unit} that separate {r.classes.map((x) => x[0].toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1')}. They reach {pct(m.score[j])} balanced accuracy, against {pct(r.full.score)} with all {s.unit}. Stability is {m.stable[j][0].toFixed(2)}. {c.filter((x) => x.ok).length} of {c.length} tests support this list.</p>
          <table><thead><tr><th>#</th><th>{s.unit === 'genes' ? 'Gene' : 'Feature'}</th><th>Highest in</th><th>In splits</th><th>In halves</th><th>q-value</th><th>Found by</th></tr></thead><tbody>{r.final.map((f, i) => <tr key={f.at}><td>{i + 1}</td><th scope="row">{f.name}</th><td>{r.classes[f.high][0]}</td><td>{Math.round(f.runs * 100)}%</td><td>{Math.round(f.halves * 100)}%</td><td><Small v={f.q} /></td><td>{f.found_by.length} of 6</td></tr>)}</tbody></table></section>
        <section><h2>Why this list</h2><ol>{c.map((x) => <li key={x.title}><b>{x.title}.</b> {x.text}</li>)}</ol></section>
        <section><h2>Methods compared</h2><p>Balanced accuracy and length of the list, {r.splits} splits.</p><Ruler r={r} method={a.method} size={a.size} height={190} /><div className="two"><Balance r={r} size={a.size} method={a.method} /><table><thead><tr><th>Method</th><th>Score</th><th>Stability</th></tr></thead><tbody>{r.methods.map((x) => <tr key={x.id} className={x.id === a.method ? 'on' : ''}><th scope="row">{x.name}</th><td>{pct(x.score[j])} ±{(x.error[j] * 100).toFixed(1)}</td><td>{x.stable[j][0].toFixed(2)}</td></tr>)}</tbody></table></div></section>
        <section><h2>Selection inside every split</h2><p>With shuffled labels, choosing {s.unit} on all samples first would report up to {pct(Math.max(...r.trap.null_wrong), 0)}. Choosing them inside every split reports {pct(r.trap.null_honest.reduce((x, y) => x + y, 0) / r.sizes.length, 0)}, which is chance. All scores in this report were made in the second way.</p><Trap r={r} height={240} /></section>
        <section><h2>How it was done</h2><p>{r.locked} of {r.samples} samples were locked away. The other {r.work} were split {r.splits} times into five parts, four to choose and train, one to test. Six methods and their consensus ranked all {num(r.features)} {s.unit} in every split. The classifier is a ridge model with balanced classes. Standard errors and t-tests use the correction of Nadeau and Bengio (2003). Stability is the measure of Nogueira, Sechidis and Brown (2018). The bound on false features follows Meinshausen and Bühlmann (2010), and is a guide, because its assumptions cannot be checked.</p><p>The method and the length were chosen with the same {r.splits} splits, so their score is slightly too kind. The locked samples are not affected.{r.notes.length ? ` ${r.notes.join(' ')}` : ''}</p></section></article></div>
  )
}
