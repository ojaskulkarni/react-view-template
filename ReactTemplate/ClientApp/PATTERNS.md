# UI Patterns — extracted from PayLedger

Generalized TypeScript/JSX excerpts for the React View Template. Each
pattern is PayLedger's working code with the finance specifics stripped
and the names made generic; the origin note under each says where the
real version lives (`/Users/ojas/Projects/PayLedger/src/…`).

---

## (a) Inline row edit — edit → in-place fields → save/cancel

The row renders plain values until Edit is clicked; then the same cells
become inputs bound to a **local draft**, Save commits the draft through
a callback, Cancel throws the draft away. The committed value never
changes until Save — the parent owns the data, the row owns the draft.

```tsx
function EditableRow({ item, onSave }: {
  item: RowItem
  onSave: (id: string, patch: Partial<RowItem>) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ name: item.name, amount: item.amount })
  if (!editing) {
    return (
      <tr>
        <td>{item.name}</td>
        <td className="num">{fmt(item.amount)}</td>
        <td><button onClick={() => { setDraft({ name: item.name, amount: item.amount }); setEditing(true) }}>Edit</button></td>
      </tr>
    )
  }
  return (
    <tr>
      <td><input value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} /></td>
      <td className="num"><input type="number" value={draft.amount}
        onChange={e => setDraft(d => ({ ...d, amount: Number(e.target.value) }))} /></td>
      <td>
        <button onClick={() => { onSave(item.id, draft); setEditing(false) }}>Save</button>
        <button onClick={() => setEditing(false)}>Cancel</button>
      </td>
    </tr>
  )
}
```

Two PayLedger primitives this is assembled from, worth keeping in mind:

- **Live inline input** (no edit mode at all): a summary value renders
  as an `<input>` in place, and every keystroke calls up to the parent,
  which keeps an override map and syncs the change outward. Use this
  when the field is a single number and undo is cheap.
- **Value-as-button**: when a cell's whole job is a binary state, the
  value itself is the button — color carries the state, and a read-only
  variant renders the same pill as a plain `<span>` so viewers see the
  state but can't change it.

> Origin: `components/PeriodView.tsx` (the adjustable opening-balance
> input in the summary strip; the amount toggle buttons) and `App.tsx`
> (the `openingOverrides` state map + `onOpeningChange` → sync-out
> callback the input feeds).

---

## (b) Expandable row — toggle reveals a detail/history mini-table

One piece of state (`expandedId`) means at most one row is open. Each
row is a `<Fragment>` of two `<tr>`s: the summary row, and — when open —
a full-width row whose cell holds a small nested table. History is
grouped by owner id into a `Map` once, sorted ascending for math, and
rendered newest-first with each row's delta against the previous one.

```tsx
export default function ItemTable({ items, history }: { items: Item[]; history: HistoryEntry[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const historyById = new Map<string, HistoryEntry[]>()
  for (const h of history) {
    const list = historyById.get(h.itemId) ?? []
    list.push(h)
    historyById.set(h.itemId, list)
  }
  for (const list of historyById.values()) list.sort((x, y) => x.date.localeCompare(y.date))
  return (
    <table>
      <tbody>
        {items.map(item => {
          const rows = historyById.get(item.id) ?? []
          const open = expandedId === item.id
          return (
            <Fragment key={item.id}>
              <tr>
                <td>
                  {rows.length > 0 && (
                    <button type="button" aria-expanded={open}
                      aria-label={`History for ${item.name}`}
                      onClick={() => setExpandedId(open ? null : item.id)}>
                      {open ? '▾' : '▸'}
                    </button>
                  )}
                  {item.name}
                </td>
                <td className="num">{fmt(item.value)}</td>
              </tr>
              {open && rows.length > 0 && (
                <tr>
                  <td colSpan={2}>
                    <table className="table table-sm mb-0">
                      <thead><tr><th>Date</th><th className="num">Value</th><th className="num">Change</th></tr></thead>
                      <tbody>
                        {[...rows].reverse().map((r, i) => {
                          const prev = rows[rows.length - 2 - i]
                          const change = prev ? r.value - prev.value : undefined
                          return (
                            <tr key={r.date}>
                              <td>{r.date}</td>
                              <td className="num">{fmt(r.value)}</td>
                              <td className="num">{change == null ? '—' : (change > 0 ? '+' : '') + fmt(change)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}
```

> Origin: `components/AccountView.tsx` — a card row expands to its
> monthly available-credit snapshot history, with the change-in-available
> column computed against the previous snapshot.

---

## (c) Collapsible tree/list — grouped sections of expandable nodes

Fixed sections group the nodes; each node is a native
`<details>/<summary>` element (keyboard- and screen-reader-friendly,
no state needed), with the node's total in the summary line and its
detail rows as small tables inside. Grouping is done with plain filter
helpers over one flat array — no tree data structure.

```tsx
const SECTIONS: { type: string; title: string }[] = [
  { type: 'group-a', title: 'Group A' },
  { type: 'group-b', title: 'Group B' },
]

export default function TreeView({ nodes, details }: { nodes: Node[]; details: DetailRow[] }) {
  const inSection = (t: string) => nodes.filter(n => n.type === t)
  const sectionTotal = (t: string) => inSection(t).reduce((s, n) => s + n.value, 0)
  const detailsFor = (id: string) => details.filter(d => d.nodeId === id)
  return (
    <section className="panel-section">
      {SECTIONS.map(sec => (
        <div key={sec.type}>
          <h3 style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>{sec.title}</span><span>{fmt(sectionTotal(sec.type))}</span>
          </h3>
          {inSection(sec.type).map(node => {
            const rows = detailsFor(node.id)
            return (
              <details key={node.id} style={{ border: '1px solid var(--line)', borderRadius: 6, marginBottom: 6, padding: '4px 10px' }}>
                <summary style={{ display: 'flex', justifyContent: 'space-between', cursor: 'pointer', fontWeight: 600 }}>
                  <span>{node.label}</span><span>{fmt(node.value)}</span>
                </summary>
                {node.note && <p className="sub">{node.note}</p>}
                {rows.length > 0 ? (
                  <table className="table table-sm">
                    <tbody>
                      {rows.map(r => (
                        <tr key={r.id}><td>{r.text}</td><td className="num">{fmt(r.value)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                ) : <p className="sub">No entries yet.</p>}
              </details>
            )
          })}
        </div>
      ))}
    </section>
  )
}
```

> Origin: `components/LedgerView.tsx` — the chart of accounts rendered
> as a balance tree: five fixed sections, every account head a
> `<details>` node expanding to its subsidiary entries.

---

## (d) Typed data layer — one data object, fetched once, rendered from

The whole app renders from **one typed object**. A `DataSource`
interface hides where it comes from; implementations are swapped behind
it without the UI noticing. Two rules do the heavy lifting:

1. **Validate the shape, then trust the types** — a fetched payload is
   checked for its top-level arrays before it is cast to the data type.
2. **Failure fallback depends on the source** — a file source may fall
   back to a bundled copy; an authenticated API source must fall back
   to an *empty* object, never to bundled real data (the bundle is
   public, so real data in it would bypass the login).

```ts
// domain/types.ts — the model: facts only; every total is derived.
export interface Item { id: string; name: string; value: number }
export interface HistoryEntry { itemId: string; date: string; value: number }

// data/app-data.ts — the single object the UI renders from.
export interface AppData {
  items: Item[]
  /** Server-only enrichment; absent in the bundled fallback,
   *  so consumers must default it to []. */
  history?: HistoryEntry[]
}
export const emptyData: AppData = { items: [], history: [] }
export const bundledData = appDataJson as unknown as AppData

// data/source.ts — the ONLY module that knows where data comes from.
export interface DataSource { load(): Promise<AppData> }

export class JsonFileSource implements DataSource {
  constructor(private url = '/app-data.json') {}
  async load(): Promise<AppData> {
    try {
      const res = await fetch(this.url, { cache: 'no-store' })
      if (!res.ok) return bundledData
      const data = (await res.json()) as AppData
      if (!Array.isArray(data.items)) return bundledData
      return data
    } catch { return bundledData }
  }
}

export class ApiSource implements DataSource {
  constructor(private baseUrl: string) {}
  async load(): Promise<AppData> {
    try {
      const token = localStorage.getItem('app-token')
      const res = await fetch(this.baseUrl + '/data', {
        cache: 'no-store',
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      })
      if (!res.ok) return emptyData // 401 / server down — never bundledData
      const data = (await res.json()) as AppData
      if (!Array.isArray(data.items)) return emptyData
      return data
    } catch { return emptyData }
  }
}

const apiBase = import.meta.env?.VITE_APP_API
export const dataSource: DataSource = apiBase ? new ApiSource(apiBase) : new JsonFileSource()

/** Poll the source; call back only when the data actually changed
 *  (cheap JSON-stringify diff) — this is what makes the UI auto-update
 *  when the backend data changes. Returns the stop function. */
export function watchData(onChange: (d: AppData) => void, intervalMs = 30000): () => void {
  let last = ''
  let stopped = false
  const tick = async () => {
    const d = await dataSource.load()
    const key = JSON.stringify(d)
    if (!stopped && key !== last) { last = key; onChange(d) }
  }
  void tick()
  const id = setInterval(tick, intervalMs)
  return () => { stopped = true; clearInterval(id) }
}
```

App-side, the whole wiring is two lines — state plus the watcher — and
every component receives a slice of the one object as props:

```tsx
const [data, setData] = useState<AppData>(() => (apiConfigured ? emptyData : bundledData))
useEffect(() => watchData(setData), [])
```

Supporting habits worth carrying over: a `num()` coercion helper so
string/NULL numbers from a database total as 0 instead of NaN, and
formatting helpers (`money()`) living beside the types so every view
formats identically.

> Origin: `data/ledger.ts` (the `LedgerData` object, bundled fallback,
> `emptyData`), `data/source.ts` (`LedgerDataSource`, `JsonFileSource`,
> `ApiSource`, `watchData`), `domain/types.ts` (the typed model and
> formatting helpers), consumed in `App.tsx`.

---

## Does not transplant

- **Finance domain logic** — `domain/engine.ts` (carry-forward chains,
  running totals, per-period totals), the room formula, interest math,
  split payments, projections, and the policy content rendered as app
  sections. The *shapes* generalize; the calculations are PayLedger's.
- **Express backend** — `server/index.js` + Postgres and its endpoints
  (`/api/ledger`, `/api/ledger-tree`, `/api/payments`, `/api/due`,
  `/api/export/*`). The template's `ApiSource` assumes *a* JSON endpoint
  exists; it does not bring one.
- **Auth/session specifics** — the login screen, token storage and its
  sessionStorage→localStorage migration, sign-out, the role-based
  read-only viewer, and its currency-conversion display path.
- **The Ask panel** — PayLedger's read-only Q&A over its own data
  (portal-ui library component plus a hand-written answer router in
  `App.tsx`); product-specific content, not a template pattern.
- **CSS left behind or renamed** — `.login-card` / `.login-badge`
  (login screen only) were dropped. Finance-named pieces were renamed,
  not dropped: `.period` → `.panel-section` (`.paid`/`.pending` →
  `.is-ok`/`.is-warn`), `.room` → `.summary-strip`, `.anchor` (payday
  banner) → `.section-banner`, `.amt-btn` → `.value-btn`, `.c-date` /
  `.c-status` → `.col-date` / `.col-status`, `--paid-bg` / `--pend-bg`
  / `--room-bg` → `--ok-bg` / `--warn-bg` / `--summary-bg`, and the
  `--portal-*` component-theme variables → `--ui-*`. The one rule
  dropped outright was the phone-breakpoint `.room input { width: 96px
  !important; }` currency-width hack — `.summary-strip input` keeps a
  plain 96px width at phone size instead.
