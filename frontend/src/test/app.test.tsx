import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import App from '../App'
import type { Result, Study } from '../api'
import { claims } from '../parts/Proof'
import { byStrength, draw, returns, spreadOut, type View } from '../parts/scenes'

const load = (n: string) => JSON.parse(gunzipSync(readFileSync(`../backend/genesift/studies/${n}.json.gz`)).toString()) as Result
const all: Record<string, Result> = { tumours: load('tumours'), prostate: load('prostate'), invented: load('invented') }
const t = all.tumours
const card = (id: string, more: Partial<Study> = {}): Study => ({ id, ready: true, state: 'done', name: id, about: 'About it', source: 'TCGA', label: 'y', unit: 'genes', summary: { samples: 500, features: 20243, classes: ['a', 'b'], method: 'L1 path', size: 12, score: 0.99, stable: 0.91, locked: 0.98, first: ['KLK2'], curve: [] }, ...more })
let mine: Study
const calls: { url: string; method: string; body: unknown }[] = []
const reply = (b: unknown, s = 200) => Promise.resolve(new Response(s === 204 ? null : JSON.stringify(b), { status: s }))
beforeEach(() => {
  calls.length = 0; mine = card('abc', { ready: false, name: 'Mine', unit: 'features' })
  vi.stubGlobal('scrollTo', () => undefined); Element.prototype.scrollIntoView = () => undefined
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'; calls.push({ url, method, body: typeof init.body === 'string' ? JSON.parse(init.body) : null })
    const m = url.match(/^\/api\/studies\/(\w+)(\/\w+)?/)
    if (url === '/api/tables') return reply({ table: 't1', file: 'my_cells.csv', samples: 120, columns: 900, numbers: 898, labels: [{ name: 'state', classes: [['ill', 70], ['well', 50]], sure: true }, { name: 'sex', classes: [['f', 60], ['m', 60]], sure: true }] }, 201)
    if (url === '/api/studies') return method === 'POST' ? reply({ ...mine, state: 'running', summary: undefined, progress: 0, step: 'Waiting' }, 201) : reply([mine, card('tumours'), card('prostate'), card('invented')])
    if (m?.[2] === '/result') return reply(all[m[1]] ?? all.invented)
    if (m?.[2] === '/values') return reply({ y: [0, 0, 1, 1], values: url.split('=')[1].split(',').map(() => [1, 2, 3, 4]) })
    if (m) return method === 'DELETE' ? reply(null, 204) : reply(m[1] === 'abc' ? mine : m[1] in all ? card(m[1]) : { detail: 'This study does not exist.' }, m[1] === 'abc' || m[1] in all ? 200 : 404)
    return reply({ detail: 'Not found' }, 404)
  }))
})
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)

test('every view puts every feature inside the figure', () => {
  for (const r of Object.values(all)) for (const view of ['all', 'signal', 'stable', 'agree', 'values'] as View[]) for (const [w, h] of [[1000, 600], [390, 420]]) {
    const y = Array.from({ length: 100 }, (_, i) => i % r.classes.length), d = draw(r, { view, w, h, method: 'lasso', size: 12, dark: false, picked: 3, unit: 'genes', values: { y, values: Array.from({ length: 12 }, () => y.map((v) => v + 1)) } }, byStrength(r))
    expect(d.size.length).toBe(r.features)
    let out = 0; for (let i = 0; i < r.features; i++) if (!(d.pos[i * 2] >= -2 && d.pos[i * 2] <= w + 2 && d.pos[i * 2 + 1] >= -2 && d.pos[i * 2 + 1] <= h + 2)) out++
    expect(out, view).toBe(0)
  }
})
test('the browser counts returning features like the engine', () => {
  for (const r of Object.values(all)) { const b = returns(r, r.advice.method, r.advice.size); for (const f of r.final) expect(b[f.at]).toBeCloseTo(f.runs, 5) }
})
test('labels do not cover each other', () => {
  const l = spreadOut(Array.from({ length: 9 }, (_, i) => ({ at: i, x: 100, y: 200 + i, text: 'GENE', cls: 0, side: 'right' as const })))
  const y = l.map((v) => v.ty).sort((a, b) => a - b); for (let i = 1; i < y.length; i++) expect(y[i] - y[i - 1]).toBeGreaterThan(14)
})
test('claims follow the numbers, also when they are bad', () => {
  expect(claims(t, 'genes').every((c) => c.ok)).toBe(true)
  const weak = structuredClone(t); weak.proof.random.scores.fill(1); weak.proof.locked = { ...weak.proof.locked, p: 0.4, low: 0.1 }; weak.proof.versus_full = { gain: -0.2, low: -0.25, high: -0.15, p: 0.0001 }
  const c = claims(weak, 'genes'); expect([c[0].ok, c[3].ok, c[5].ok]).toEqual([false, false, false]); expect(c[0].title).toMatch(/^Weaker/)
})
test('the front page tells the real numbers', async () => {
  open('/'); expect(await screen.findByText(/19,116 of 20,243 genes/)).toBeTruthy(); expect(screen.getByText('99 right')).toBeTruthy()
  expect(await screen.findByText('8 of 8')).toBeTruthy(); expect((await screen.findAllByText('Mine')).length).toBe(1)
})
test('study: length, method, gene, and back', async () => {
  open('/s/tumours'); expect(await screen.findByRole('heading', { level: 1, name: /12 genes/ })).toBeTruthy()
  fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' }); expect(screen.getByRole('heading', { level: 1, name: /20 genes/ })).toBeTruthy(); expect(screen.getByText('Your choice')).toBeTruthy()
  expect((screen.getByRole('link', { name: 'List' }) as HTMLAnchorElement).href).toContain('method=lasso&size=20')
  await userEvent.click(screen.getByRole('button', { name: 'Methods' })); await userEvent.click(screen.getByRole('button', { name: 'mRMR' })); expect(screen.getByRole('heading', { level: 1, name: /by mRMR/ })).toBeTruthy()
  await userEvent.click(screen.getByText('Back to the recommended list')); await userEvent.click(screen.getByRole('button', { name: 'List' }))
  await userEvent.click(screen.getByRole('button', { name: /KLK3/ })); expect(await screen.findByRole('heading', { name: 'KLK3' })).toBeTruthy(); expect((screen.getByRole('link', { name: /What is known/ }) as HTMLAnchorElement).href).toContain('KLK3')
  await userEvent.click(screen.getByRole('button', { name: 'Close' })); await userEvent.click(screen.getByRole('button', { name: 'Proof' })); expect(screen.getByText('99 of 100 locked samples are right')).toBeTruthy()
})
test('upload, choose the class, start', async () => {
  open('/new'); fireEvent.change(screen.getByTestId('file'), { target: { files: [new File(['x'], 'my_cells.csv')] } })
  await userEvent.selectOptions(await screen.findByLabelText('The column with the class'), 'sex'); await userEvent.click(screen.getByRole('button', { name: 'Start the study' }))
  await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/api/studies')?.body).toEqual({ table: 't1', label: 'sex', name: 'my cells', file: 'my_cells.csv' }))
})
test('own studies can be deleted, failed ones explain themselves', async () => {
  mine = { ...mine, state: 'failed', step: 'The label needs two classes.' }; open('/s/abc'); expect(await screen.findByText('The label needs two classes.')).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Delete' })); await userEvent.click(within(screen.getByRole('dialog', { hidden: true })).getByText('Delete study')); await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true))
})
test('report and unknown study', async () => {
  const a = open('/s/prostate/report'); expect(await screen.findByText(/locked samples are right/)).toBeTruthy(); a.unmount()
  open('/s/nope'); expect(await screen.findByText('This study does not exist.')).toBeTruthy()
})
