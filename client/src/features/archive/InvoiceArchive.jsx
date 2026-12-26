import { useEffect, useMemo, useState } from 'react'
import { Mic, MoreHorizontal, Search, X } from 'lucide-react'
import { inr as money } from '../../shared/currency.js'
import { requestJson } from '../../shared/api.js'
import { downloadCsv } from '../../shared/csv.js'

export default function InvoiceArchive({ command, setActivePage }) {
  const { voice, interpreting, openCommandEditor, notice, showVoiceReview, setNotice } = command
  const [invoices, setInvoices] = useState([])
  const [invoicesLoading, setInvoicesLoading] = useState(true)
  const [invoiceError, setInvoiceError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All invoices')
  const visible = useMemo(() => invoices.filter(invoice =>
    (filter === 'All invoices' || invoice.status === filter) &&
    `${invoice.customer} ${invoice.id} ${invoice.status}`.toLowerCase().includes(query.toLowerCase()),
  ), [invoices, query, filter])

  const loadInvoices = async () => {
    setInvoicesLoading(true)
    setInvoiceError('')
    try {
      const result = await requestJson('/api/invoices')
      setInvoices(Array.isArray(result) ? result : [])
    } catch (error) {
      setInvoiceError(error.message || 'Could not load historical invoices.')
    } finally {
      setInvoicesLoading(false)
    }
  }

  useEffect(() => { loadInvoices() }, [])
  const exportCsv = () => downloadCsv('grocery-invoices.csv', 'Invoice,Customer,Date,Due date,Status,Amount',
    visible.map(invoice => [invoice.id, invoice.customer, invoice.date, invoice.due, invoice.status, invoice.amount]))

  return <>
    <button className="history-back" onClick={() => setActivePage('Sales History')}>← Sales History</button>
    <div className="greeting-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> BILLING RECORDS</div><h1>Legacy invoices</h1><p className="subhead">Read-only invoices from the legacy billing schema. New grocery bills are prepared in POS Billing.</p></div>
      <button className="button button-dark new-invoice" disabled={voice !== 'idle' || interpreting} onClick={openCommandEditor}><Mic size={17} /> Voice proposal</button></div>
    {notice && !showVoiceReview && <div className="catalog-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notification"><X size={14} /></button></div>}
    {invoiceError && <div className="catalog-error" role="alert">{invoiceError}<button className="button button-outline" onClick={loadInvoices}>Retry</button></div>}
    <section className="invoice-card">
      <div className="table-heading"><div><h2>Invoice archive <span className="total-pill">{invoices.length}</span></h2><p>Historical records only; this screen cannot create or edit invoices.</p><p className="proposal-safety">Legacy records have no saved currency code. Amounts are shown in INR as a display convention; verify original currency before accounting use.</p></div><div className="table-actions"><label className="search-box"><Search size={16} /><input aria-label="Search invoices" placeholder="Search invoices…" value={query} onChange={event => setQuery(event.target.value)} /></label><button className="button button-outline export-button" onClick={exportCsv} disabled={!visible.length}>Export</button></div></div>
      <div className="filter-row">{['All invoices', 'Paid', 'Pending', 'Overdue'].map(status => <button key={status} className={`filter-tab ${filter === status ? 'selected' : ''}`} onClick={() => setFilter(status)}>{status}</button>)}</div>
      <div className="table-wrap"><table><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>DATE</th><th>AMOUNT (INR)</th><th>STATUS</th><th /></tr></thead><tbody>{visible.map(row => <tr key={row.id}><td><span className="invoice-id">{row.id}</span><small className="row-caption">{row.items}</small></td><td><div className="client-cell"><span className={`client-avatar ${row.color}`}>{row.initials}</span><span><b>{row.customer}</b><small>{row.email}</small></span></div></td><td><span className="date-cell">{row.date}</span><small className="row-caption">Due {row.due}</small></td><td className="amount-cell">{money(row.amount)}</td><td><span className={`status status-${row.status.toLowerCase()}`}><i />{row.status}</span></td><td><MoreHorizontal size={18} aria-hidden="true" /></td></tr>)}</tbody></table>
        {invoicesLoading && <div className="empty-state">Loading invoice records…</div>}
        {!invoicesLoading && !invoiceError && visible.length === 0 && <div className="empty-state">{invoices.length ? 'No invoices match these filters.' : 'No historical invoices are recorded yet. Start a grocery bill in POS Billing.'}</div>}
      </div>
      <footer className="table-footer"><span>Showing <b>{visible.length}</b> of <b>{invoices.length}</b> invoices</span></footer>
    </section>
  </>
}
