import type { ReactNode } from 'react'
import { Check, Minus } from 'lucide-react'
import { num, pText, pct, sign, type Result } from '../api'
import { Confusion, Luck, Range } from './charts'

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
export interface Claim { ok: boolean; title: string; text: string; figure?: ReactNode }
/** The case for the recommended list, one claim at a time. A claim that fails is shown like the others. */
export function claims(r: Result, unit: string): Claim[] {
  const p = r.proof, k = r.advice.size, m = r.methods.find((x) => x.id === r.advice.method)!, j = r.sizes.indexOf(k), f = p.versus_full, own = mean(p.own.slice(0, 5)), as = p.random.scores.filter((s) => s >= own).length, [t, bound, safe] = p.bounds[0], st = m.stable[j], L = p.locked, fdr = r.final.filter((x) => x.q < 0.05).length, chance = r.trap.chance
  return [
    { ok: f.high > -0.01 && f.p > 0.05 || f.gain >= 0, title: f.gain > 0 && f.p < 0.05 ? `Better than all ${num(r.features)}` : f.p > 0.05 ? `As good as all ${num(r.features)}, as far as we can tell` : `Weaker than all ${num(r.features)}`, text: `The difference is ${sign(f.gain * 100)} points (95% range ${sign(f.low * 100)} to ${sign(f.high * 100)}, ${pText(f.p)}). Corrected t-test on the same ${r.splits} splits.`, figure: <Range low={f.low} mid={f.gain} high={f.high} from={Math.min(-0.1, f.low)} to={Math.max(0.1, f.high)} zero={0} /> },
    { ok: st[0] >= 0.6, title: st[0] >= 0.75 ? 'The list returns' : st[0] >= 0.5 ? 'Most of the list returns' : 'The list changes from sample to sample', text: `Stability is ${st[0].toFixed(2)} (95% range ${st[1].toFixed(2)} to ${st[2].toFixed(2)}). 0 would be luck, 1 the same list every time.`, figure: <Range low={st[1]} mid={st[0]} high={st[2]} from={0} to={1} /> },
    { ok: safe >= k * 0.5, title: `${safe} of ${k} return even with half of the samples`, text: `The selection was repeated on ${p.halves} halves. At least ${Math.round(t * 100)}% of them chose these ${safe}. Without any real link, ${bound < 0.01 ? 'fewer than 0.01' : `at most ${bound.toFixed(2)}`} ${unit} would be expected to get this far.` },
    { ok: as / p.random.times < 0.05, title: as === 0 ? 'No random list comes close' : as / p.random.times < 0.05 ? 'Hardly any random list is as good' : 'Some random lists are as good', text: `${p.random.times} lists of ${k} random ${unit} were tried. ${as === 0 ? 'None' : as} of them reached this score. ${mean(p.random.scores) > chance + 0.1 ? 'They score well above chance, because the signal is spread over the whole table. That is known from cancer data.' : 'Most of them are close to chance.'}`, figure: <Luck scores={p.random.scores} own={own} chance={chance} /> },
    { ok: fdr === k, title: `${fdr === k ? 'All' : fdr} of ${k} are significant by themselves`, text: `F-test for each one, with the false discovery rate held at 5% over all ${num(r.features)} ${unit}.` },
    { ok: L.p < 0.05 && L.low > chance, title: `${L.right} of ${L.samples} locked samples are right`, text: `These samples were put away before the first step and used once. Balanced accuracy ${pct(L.score)} (95% range ${pct(L.low)} to ${pct(L.high)}), ${pText(L.p)} against shuffled labels. All ${num(r.features)} ${unit} reach ${pct(L.full)}.`, figure: <Confusion table={L.table} classes={r.classes.map((c) => c[0])} /> },
  ]
}
export default function Proof({ r, unit, adv }: { r: Result; unit: string; adv: boolean }) {
  const c = claims(r, unit), good = c.filter((x) => x.ok).length
  return <div className="proof">{!adv && <p className="hint">These tests belong to the recommended list, {r.advice.size} {unit} by {r.advice.name}.</p>}<p className="sum"><b>{good} of {c.length}</b> tests support this list.</p>{c.map((x) => <section key={x.title} className={x.ok ? 'ok' : 'open'}><h3>{x.ok ? <Check size={17} aria-label="Supports the list" /> : <Minus size={17} aria-label="Does not support the list" />}{x.title}</h3><p>{x.text}</p>{x.figure}</section>)}{r.notes.length > 0 && <ul className="small">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>}</div>
}
