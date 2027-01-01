import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileUp } from 'lucide-react'
import { api, num, type Upload } from '../api'
import { Name, Theme } from '../parts/bits'

export default function New() {
  const go = useNavigate(), input = useRef<HTMLInputElement>(null), [up, setUp] = useState<Upload | null>(null), [busy, setBusy] = useState(false), [over, setOver] = useState(false), [error, setError] = useState(''), [label, setLabel] = useState(''), [name, setName] = useState('')
  useEffect(() => { document.title = 'New study | GeneSift' }, [])
  const take = async (f?: File) => { if (!f || busy) return; setBusy(true); setError(''); try { const u = await api.upload(f); setUp(u); setLabel(u.labels[0]?.name ?? ''); setName(u.file.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')) } catch (e) { setError((e as Error).message) } setBusy(false) }
  const start = async () => { setBusy(true); setError(''); try { const s = await api.start({ table: up!.table, label, name: name.trim() || 'My study', file: up!.file }); go(`/s/${s.id}`) } catch (e) { setError((e as Error).message); setBusy(false) } }
  const c = up?.labels.find((l) => l.name === label), total = c?.classes.reduce((a, b) => a + b[1], 0) ?? 1
  return (
    <div className="new"><header className="top"><Name /><div><Theme /></div></header>
      <main>{!up ? <><h1>Bring a wide table</h1><p className="lead">Many columns, few rows. One row per sample, one column that says what the sample is.</p>{error && <p className="alert" role="alert">{error}</p>}
        <div className={`drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]) }}><FileUp size={30} strokeWidth={1.5} aria-hidden /><p><b>{busy ? 'Reading your table…' : 'Drop your file here'}</b>CSV, TSV, Excel or Parquet, up to 400 MB</p><button type="button" className="btn big" onClick={() => input.current?.click()} disabled={busy}>Choose a file</button><input ref={input} type="file" hidden data-testid="file" accept=".csv,.tsv,.txt,.gz,.xlsx,.xlsm,.parquet,.pq" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = '' }} /></div>
        <div className="shape"><table aria-label="Example of a table"><thead><tr><th>type</th><th>KLK3</th><th>SFTPB</th><th>CDX1</th><th>…</th></tr></thead><tbody><tr><td>Prostate</td><td>17.2</td><td>0.6</td><td>0.0</td><td /></tr><tr><td>Lung</td><td>0.4</td><td>15.9</td><td>0.2</td><td /></tr><tr><td>Colon</td><td>0.0</td><td>0.3</td><td>9.8</td><td /></tr></tbody></table><ul><li>At least 60 samples, and 15 in every class</li><li>2 to 8 classes</li><li>50 to 30,000 columns with numbers</li><li>Empty cells are fine. Text columns are left out</li></ul></div></>
        : <><h1>What are you looking for?</h1><p className="lead">{up.file}: {num(up.samples)} samples and {num(up.columns)} columns.</p>{error && <p className="alert" role="alert">{error}</p>}
          {up.labels.length ? <div className="form"><label>The column with the class<select value={label} onChange={(e) => setLabel(e.target.value)}>{up.labels.map((l) => <option key={l.name}>{l.name}</option>)}</select></label>
            {c && <div className="classes">{c.classes.map(([n, k], i) => <p key={n}><span><i className={`cls c${i}`} />{n}</span><i style={{ width: `${(k / total) * 100}%` }} className={`cls c${i}`} /><b>{k}</b></p>)}</div>}
            <label>Name of the study<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label><div className="row"><button type="button" className="btn big" onClick={() => void start()} disabled={busy || !label}>{busy ? 'Starting…' : 'Start the study'}</button><button type="button" className="btn big line" onClick={() => setUp(null)}>Use another file</button></div><p className="small">A table with 500 samples and 20,000 columns takes one to three minutes.</p></div>
            : <div className="form"><p>No column with 2 to 8 classes was found. Each class needs at least 15 samples. Put the class in the first or the last column and try again.</p><button type="button" className="btn big" onClick={() => setUp(null)}>Use another file</button></div>}</>}</main></div>
  )
}
