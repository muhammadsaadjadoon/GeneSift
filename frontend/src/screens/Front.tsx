import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { api, many, num, pct, word, type MethodId, type Result, type Study } from '../api'
import { Key, Name, Theme } from '../parts/bits'
import { Fact, Trap } from '../parts/charts'
import type { View } from '../parts/scenes'
import Stage from '../parts/Stage'
import { useApp } from '../ctx'

interface Step { view: View; method: MethodId; size: number }
const METHODS: [string, string, string][] = [
  ['ANOVA F-test', 'Filter', 'Looks at one feature at a time. Fast, and it picks many copies of the same signal.'], ['Kruskal-Wallis', 'Filter on ranks', 'The same question, asked about ranks. One extreme sample cannot decide.'], ['mRMR', 'Filter, minimum redundancy', 'A strong feature counts less if it repeats what is already on the list.'],
  ['Ridge RFE', 'Wrapper', 'Trains a model on everything, drops the weakest 30%, and repeats.'], ['L1 path', 'Embedded', 'A sparse linear model. Features join while its penalty is relaxed.'], ['Extra trees', 'Embedded', '400 random trees. The only one here that sees features working together.'],
]
const FAQ: [string, string][] = [
  ['Why not simply take the smallest p-values?', 'Because in wide tables almost everything can be significant. A p-value says that a feature is linked to the class. It does not say that you need it, or that it will be picked again next time.'],
  ['What does stability mean?', 'The study chooses features 20 times, each time on other samples. Stability compares the 20 lists. 1 means always the same list, 0 means no better than picking at random. It is the measure of Nogueira, Sechidis and Brown (2018).'],
  ['How is the final list chosen?', 'Lists of up to 50 features that score within one standard error of the best one are equally good. Among them, GeneSift keeps those whose stability is not clearly lower than the best, and takes the shortest.'],
  ['Are these genes the cause of the cancer?', 'No. They tell the tumours apart. Many of them simply show which organ the tumour comes from. GeneSift is made for research and teaching, not for diagnosis.'],
  ['What can I bring?', 'A CSV, TSV, Excel or Parquet file with one row per sample, one column with the class, and 50 to 30,000 columns with numbers. At least 60 samples, and 15 in every class.'],
  ['Where does my table go?', 'It stays in a folder on this computer. Nothing is sent anywhere, and you can delete it at any time.'],
]

/** Which step of the story is in the middle of the window? */
function useStep(n: number) {
  const [at, setAt] = useState(0), refs = useRef<(HTMLElement | null)[]>([])
  useEffect(() => {
    const look = () => { const mid = window.innerHeight * 0.55; let best = 0; refs.current.slice(0, n).forEach((e, i) => { if (e && e.getBoundingClientRect().top < mid) best = i }); setAt(best) }
    look(); window.addEventListener('scroll', look, { passive: true }); window.addEventListener('resize', look); return () => { window.removeEventListener('scroll', look); window.removeEventListener('resize', look) }
  }, [n])
  return [at, refs] as const
}

export default function Front() {
  const { dark } = useApp(), [r, setR] = useState<Result | null>(null), [planted, setPlanted] = useState<Result | null>(null), [list, setList] = useState<Study[]>([]), [error, setError] = useState(''), [slim, setSlim] = useState(() => window.innerWidth < 900)
  useEffect(() => { document.title = 'GeneSift'; api.result('tumours').then(setR, (e: Error) => setError(e.message)); api.result('invented').then(setPlanted, () => undefined); api.studies().then(setList, () => undefined); const f = () => setSlim(window.innerWidth < 900); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  const [at, refs] = useStep(6), a = r?.advice, j = r && a ? r.sizes.indexOf(a.size) : 0, m = r?.methods.find((x) => x.id === a?.method), f = r?.methods.find((x) => x.id === 'forest'), lock = r?.proof.locked
  const steps: Step[] = [{ view: 'all', method: a?.method ?? 'lasso', size: 12 }, { view: 'signal', method: a?.method ?? 'lasso', size: 12 }, { view: 'stable', method: 'forest', size: 12 }, { view: 'stable', method: a?.method ?? 'lasso', size: 12 }, { view: 'agree', method: a?.method ?? 'lasso', size: 50 }, { view: 'values', method: a?.method ?? 'lasso', size: 12 }], now = steps[at], set = (i: number) => (e: HTMLElement | null) => { refs.current[i] = e }
  const mine = list.filter((s) => !s.ready), ready = list.filter((s) => s.ready), worst = planted ? Math.max(...planted.trap.null_wrong) : 0
  return (
    <div className="front">
      <header className="top"><Name /><nav aria-label="Main"><a href="#mistake">The mistake</a><a href="#methods">Methods</a><a href="#studies">Studies</a><a href="#questions">Questions</a></nav><div><Theme /><Link to="/new" className="btn">New study</Link></div></header>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="story">
        <div className="story-stage"><div className={`story-view ${now.view}`}>{r && <Stage id="tumours" r={r} view={now.view} method={now.method} size={now.size} dark={dark} unit="genes" quiet pad={now.view === 'all' ? (slim ? [18, 18, 18, 18] : [46, 60, 62, 60]) : slim ? [34, 14, 50, now.view === 'values' ? 84 : 46] : [64, 40, 112, now.view === 'values' ? 112 : 72]} label={`${num(r.features)} genes, shown as ${now.view}`} />}{r && <Key classes={r.classes.map((c) => c[0])} />}</div></div>
        <div className="story-text">
          <section ref={set(0)} className="hero"><h1>{r ? num(r.features) : '20,243'} genes.<br />{word(a?.size ?? 12, true)} are enough.</h1><p>Every dot is a gene, measured in {r?.samples ?? 500} tumours. GeneSift finds the few that tell five cancers apart, and shows why you can rely on them.</p><div className="row"><Link to="/s/tumours" className="btn big">Open this study</Link><Link to="/new" className="btn big line">Use your own table</Link></div></section>
          {r && m && f && lock && <>
            <section ref={set(1)}><h2>Almost everything is significant</h2><p>{num(r.significant)} of {num(r.features)} genes pass a strict test, with the false discovery rate held at 5%. That is {pct(r.significant / r.features, 0)}. A small p-value is easy to get here. It cannot tell you which genes to keep.</p></section>
            <section ref={set(2)}><h2>Ask again, and the list changes</h2><p>Here, 400 random trees chose their best 12 genes, 20 times on slightly different patients. Look how few of them come back. Stability: <b>{f.stable[j][0].toFixed(2)}</b>.</p><p>The score was fine every time. Only the genes were different.</p></section>
            <section ref={set(3)}><h2>A list that returns</h2><p>The {m.name} picks nearly the same 12 genes every time. Stability: <b>{m.stable[j][0].toFixed(2)}</b>. The score is {pct(m.score[j])}, as good as with all {num(r.features)} genes.</p></section>
            <section ref={set(4)}><h2>Six methods have a say</h2><p>Three filters, one wrapper and two embedded methods each name their 50 best genes. Most genes get no vote at all. The ones on the right convince everybody.</p></section>
            <section ref={set(5)}><h2>Twelve genes, seen up close</h2><p>Each row is a gene, each dot a patient. {r.final.find((g) => g.name === 'KLK3') ? <>KLK3 makes PSA, the protein behind the prostate blood test. </> : null}{r.final.find((g) => g.name === 'SFTPB') ? <>SFTPB keeps the air sacs of the lung open. </> : null}Nobody told the computer that.</p><p>On {lock.samples} patients that were locked away from the start, the list got <b>{lock.right} right</b>.</p><Link to="/s/tumours" className="btn">See all the evidence</Link></section></>}
        </div>
      </div>
      <section className="mistake" id="mistake"><div className="in"><div><h2>The mistake that makes noise look like science</h2><p>Take {planted ? num(planted.features) : '10,000'} features, and shuffle the labels so that nothing can be learned. The true score is 50%.</p><p>Now choose the best features on all samples, and cross-validate afterwards. You will report <b>{pct(worst, 0)}</b>. In 2002, Ambroise and McLachlan showed that well-known gene studies had been scored like this.</p><p>GeneSift repeats the whole selection inside every split. It reports 50%, because that is the truth.</p></div><div className="panel">{planted && <Trap r={planted} height={360} />}</div></div></section>
      {planted?.truth && <section className="planted"><div className="in"><h2>Tested where the answer is known</h2><p>We invented {planted.samples} samples with {num(planted.features)} features. Only {planted.truth.real.length} of them are real, and 50 more are tempting copies.</p><dl className="facts"><Fact big={`${planted.truth.final} of ${planted.advice.size}`}>features on the final list are real ones</Fact><Fact big={pct(planted.methods.find((x) => x.id === planted.advice.method)!.score[planted.sizes.indexOf(planted.advice.size)], 0)}>balanced accuracy with this short list</Fact><Fact big={pct(planted.full.score, 0)}>with all {num(planted.features)} features. Noise drowns the signal</Fact><Fact big={pct(planted.proof.locked.score, 0)}>on the locked samples, used only once</Fact></dl><Link to="/s/invented" className="text">Open the planted study</Link></div></section>}
      <section className="methods" id="methods"><div className="in"><h2>Six ways to choose, and a vote</h2><div className="method-list">{METHODS.map(([n, k, t]) => <div key={n}><h3>{n}</h3><small>{k}</small><p>{t}</p></div>)}</div></div></section>
      <section className="library" id="studies"><div className="in"><div className="head"><h2>Studies</h2><Link to="/new" className="btn">New study</Link></div>{mine.length > 0 && <><h3>Yours</h3><Cards list={mine} /><h3>Ready to explore</h3></>}<Cards list={ready} /></div></section>
      <section className="faq" id="questions"><div className="in"><h2>Questions</h2><div>{FAQ.map(([q, t]) => <details key={q}><summary>{q}</summary><p>{t}</p></details>)}</div></div></section>
      <footer className="end"><div className="in"><div><Name size={34} /><p>Designed and built by Muhammad Saad Jadoon, AI student at the University of Haripur.</p></div><nav aria-label="Author"><a href="https://muhammadsaadjadoon.netlify.app">Portfolio<ArrowUpRight size={15} aria-hidden /></a><a href="https://github.com/muhammadsaadjadoon">GitHub<ArrowUpRight size={15} aria-hidden /></a><a href="https://www.linkedin.com/in/muhammad-saad-jadoon">LinkedIn<ArrowUpRight size={15} aria-hidden /></a></nav><p className="small">© 2027 Muhammad Saad Jadoon. All rights reserved. Gene data: TCGA Research Network, through the UCI repository (S. Fiorini, CC BY 4.0) and UCSC Xena. Not for medical use.</p></div></footer>
    </div>
  )
}

export function Cards({ list }: { list: Study[] }) {
  return <div className="cards">{list.map((s) => { const u = s.summary; return <Link to={`/s/${s.id}`} key={s.id} className="study-card"><div><h4>{s.name}</h4><p>{s.about}</p></div>{u ? <><p className="sifted"><b>{num(u.features)}</b><svg viewBox="0 0 60 20" aria-hidden><path d="M0 2 60 9v2L0 18z" /></svg><b>{u.size}</b><span>{s.unit}</span></p><p className="first">{u.first.slice(0, 4).join(', ')}</p><dl><div><dt>Score</dt><dd>{pct(u.score, 0)}</dd></div><div><dt>Stability</dt><dd>{u.stable.toFixed(2)}</dd></div><div><dt>Locked samples</dt><dd>{pct(u.locked, 0)}</dd></div></dl></> : <p className="state">{s.state === 'running' ? <><progress max={100} value={s.progress} />{s.step}</> : s.step}</p>}<small>{u ? `${many(u.samples, 'sample')}, ${s.source}` : s.source}</small></Link> })}</div>
}
