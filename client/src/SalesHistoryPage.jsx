import { useEffect, useState } from 'react'
import { Archive, CalendarDays, ChevronLeft, ChevronRight, Download, FilePlus2, RefreshCw, Search } from 'lucide-react'
import { inr } from './DemoCheckout.jsx'
import SaleDetails from './SaleDetails.jsx'
import './salesHistory.css'

const pageSize = 15
const day = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
const time = iso => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })
const empty = { search: '', start: '', end: '', status: '' }
const labels = { today: 'Today', week: 'This week', month: 'This month' }
const notes = { week: 'Monday to today', month: 'Month to date' }
const sumNet = rows => {
  const paise = rows.reduce((sum, row) => sum + BigInt(row.net.replace('.', '')), 0n)
  return inr(Number(paise) / 100)
}

function exportRows(rows) {
  const cell = value => {
    const text = String(value ?? '')
    const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const lines = ['Bill,Date (IST),Time (IST),Customer,Lines,Status,Original INR,Refunded INR,Net INR',
    ...rows.map(row => [row.number, row.date, time(row.confirmedAt), row.customerName || 'Walk-in',
      row.itemCount, row.status, row.total, row.refunded, row.net].map(cell).join(','))]
  const url = URL.createObjectURL(new Blob(['\ufeff', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'demo-sales.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function SalesHistoryPage({ user, onArchive, onBilling }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [filters, setFilters] = useState(empty)
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)
  const manager = user.role !== 'Cashier'
  const reload = () => setRefresh(v => v + 1)
  const update = patch => { setPage(1); setFilters(current => ({ ...current, ...patch })) }

  useEffect(() => {
    if (selected) return
    const controller = new AbortController()
    setError('')
    setData(null)
    fetch('/api/sales', { signal: controller.signal }).then(async response => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load sales.')
      if (!controller.signal.aborted) setData(result)
    }).catch(reason => { if (!controller.signal.aborted) setError(reason.message) })
    return () => controller.abort()
  }, [refresh, selected])

  if (selected) return <SaleDetails id={selected} manager={manager} onBack={() => setSelected(null)}/>
  const query = filters.search.trim().toLowerCase()
  const invalidDates = filters.start && filters.end && filters.start > filters.end
  const matches = (data?.rows || []).filter(row =>
    (!query || `${row.number} ${row.customerName || 'Walk-in'}`.toLowerCase().includes(query)) &&
    (!filters.start || row.date >= filters.start) && (!filters.end || row.date <= filters.end) &&
    (!filters.status || row.status === filters.status))
  const last = Math.max(1, Math.ceil(matches.length / pageSize))
  const current = Math.min(last, page)
  const start = (current - 1) * pageSize

  return <div className="sales-history">
    <div className="greeting-row">
      <div><div className="eyebrow"><span className="eyebrow-dot"/> {manager ? 'SALES & RETURNS' : 'MY POS BILLS'}</div>
        <h1>Sales History</h1>
        <p className="subhead">{manager ? 'Confirmed POS bills and simulated cash refunds.' : 'POS bills from your drafts.'} All dates in IST.</p>
      </div>
      <div className="sales-actions">
        {manager && <button className="button button-outline" onClick={onArchive}><Archive size={15}/> Legacy archive</button>}
        <button className="button button-dark" onClick={onBilling}><FilePlus2 size={15}/> New bill</button>
      </div>
    </div>
    {error && <div className="catalog-error" role="alert">{error}<button className="button button-outline" onClick={reload}>Retry</button></div>}
    {data?.periods && <>
      <div className="sales-periods">{Object.entries(data.periods).map(([key, period]) => {
        const active = filters.start === period.start && filters.end === period.end
        return <button key={key} aria-pressed={active} onClick={() => update({ start: active ? '' : period.start, end: active ? '' : period.end })}>
          <span>{labels[key]}<CalendarDays size={16}/></span>
          <b>{inr(period.total)}</b>
          <small>{key === 'today' ? day(period.end) : notes[key]}</small>
        </button>
      })}</div>
      <p className="sales-note">Net sales after refunds, counted on the original bill date. Select a period to filter the list.</p>
    </>}
    <section className="invoice-card">
      <div className="sales-toolbar">
        <h2>POS bills <span className="total-pill">{matches.length}</span></h2>
        <div className="sales-actions">
          <button className="button button-outline" onClick={reload} aria-label="Refresh sales" title="Refresh sales"><RefreshCw size={14}/></button>
          {manager && <button className="button button-outline" onClick={() => exportRows(matches)} disabled={!matches.length}><Download size={14}/> Export CSV</button>}
        </div>
      </div>
      <div className="sales-filters">
        <label>Search<div><Search size={14}/><input type="search" placeholder="Customer or bill number" value={filters.search} onChange={event => update({ search: event.target.value })}/></div></label>
        <label>From<input type="date" value={filters.start} max={filters.end} onChange={event => update({ start: event.target.value })}/></label>
        <label>To<input type="date" value={filters.end} min={filters.start} onChange={event => update({ end: event.target.value })}/></label>
        <label>Status<select value={filters.status} onChange={event => update({ status: event.target.value })}>
          <option value="">All statuses</option>
          {['Confirmed', 'Partially returned', 'Returned', 'Cancelled'].map(status => <option key={status}>{status}</option>)}
        </select></label>
        <button className="sales-link" onClick={() => update(empty)}>Clear</button>
      </div>
      {invalidDates && <p className="catalog-error" role="alert">Choose an end date on or after the start date.</p>}
      {!data && !error && <p className="empty-state">Loading bills…</p>}
      {data && !matches.length && !invalidDates && <div className="empty-state">{data.rows.length ? 'No bills match these filters.' : 'Confirmed POS bills will appear here.'}</div>}
      {!!matches.length && <>
        <div className="table-wrap">
          <table className="sales-list"><thead><tr><th>Bill number</th><th>Customer</th><th>Date & time</th><th>Status</th><th>Net sale</th><th aria-label="View"/></tr></thead>
            <tbody>{matches.slice(start, start + pageSize).map(row => <tr key={row.id} onClick={() => setSelected(row.id)}>
              <td><button className="sales-link">{row.number}</button><small>{row.itemCount} {row.itemCount === 1 ? 'item' : 'items'}</small></td>
              <td>{row.customerName || 'Walk-in'}</td>
              <td>{day(row.date)}<small>{time(row.confirmedAt)}</small></td>
              <td><span className="sale-badge" data-status={row.status}>{row.status}</span></td>
              <td><strong>{inr(row.net)}</strong>{row.status !== 'Confirmed' && <small>{inr(row.refunded)} refunded</small>}</td>
              <td><ChevronRight size={16}/></td>
            </tr>)}</tbody>
          </table>
        </div>
        <footer className="sales-footer">
          <span>{start + 1}–{Math.min(start + pageSize, matches.length)} of {matches.length}</span>
          {manager && <b>Filtered net sales · {sumNet(matches)}</b>}
          <div className="sales-actions">
            <button className="button button-outline" disabled={current === 1} aria-label="Previous page" onClick={() => setPage(current - 1)}><ChevronLeft size={14}/></button>
            <button className="button button-outline" disabled={current === last} aria-label="Next page" onClick={() => setPage(current + 1)}><ChevronRight size={14}/></button>
          </div>
        </footer>
      </>}
    </section>
  </div>
}
