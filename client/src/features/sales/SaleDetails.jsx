import { PaymentHistory, CollectionForm } from '../payments/PaymentEditor.jsx'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Download, Printer, RotateCcw, XCircle } from 'lucide-react'
import { inr } from '../../shared/currency.js'

const stamp = value => new Date(value).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
}) + ' IST'
const qty = value => Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 })
const unit = code => code === 'l' ? 'L' : code

function ReversalForm({ sale, kind, onDismiss, onDone }) {
  const cancel = kind === 'cancel'
  const [reason, setReason] = useState('')
  const [restockAll, setRestockAll] = useState(false)
  const [lines, setLines] = useState({})
  const [review, setReview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const form = useRef(null)
  useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }) }, [review])
  const change = (id, values) => setLines(current => ({
    ...current, [id]: { quantity: '', restock: false, ...current[id], ...values },
  }))
  const available = sale.items.filter(line => Number(line.remaining) > 0)
  const items = available.filter(line => lines[line.lineNumber]?.quantity).map(line => ({
    lineNumber: line.lineNumber, ...lines[line.lineNumber],
  }))
  const submit = async event => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const body = { kind, reason, expectedCollections: sale.collectionCount, expectedRevision: sale.revision, ...(cancel ? { restockAll } : { items }) }
    try {
      const response = await fetch(`/api/sales/${sale.id}/reversals${review ? '' : '/preview'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(review ? { 'Idempotency-Key': review.key } : {}) },
        body: JSON.stringify(review ? { ...review.body, confirm: true } : body),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not process adjustment. Reopen the bill to check its status.')
      if (review) onDone(review.quote)
      else setReview({ body, quote: result, key: crypto.randomUUID() })
    } catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  const quote = review?.quote
  return <form className="sale-adjust invoice-card" onSubmit={submit} ref={form}>
    <h2>{cancel ? 'Cancel entire bill' : 'Return items'} · {sale.number}</h2>
    {error && <p className="catalog-error" role="alert">{error}</p>}
    {!review ? <fieldset disabled={busy}>
      {cancel ? <label className="restock-check"><input type="checkbox" required checked={restockAll} onChange={event => setRestockAll(event.target.checked)}/>
        All goods are saleable and were never handed over or have been received back. Restore all stock and reverse the full demo payment.</label>
        : <>
          <p>Enter only the quantities being returned. Tick Restock for goods accepted back into saleable stock.</p>
          {available.map(line => <div className="return-item" key={line.lineNumber}>
            <div><b>{line.lineNumber}. {line.productName}</b><small>{qty(line.remaining)} {line.unitCode} available to return</small></div>
            <label>Return quantity<input type="number" step="0.001" min="0.001" max={line.remaining} placeholder="0"
              value={lines[line.lineNumber]?.quantity || ''} onChange={event => change(line.lineNumber, { quantity: event.target.value })}/></label>
            <label className="restock-check"><input type="checkbox" checked={!!lines[line.lineNumber]?.restock}
              onChange={event => change(line.lineNumber, { restock: event.target.checked })}/> Restock</label>
          </div>)}
        </>}
      <label className="adjust-reason">Reason<input type="text" required maxLength={240} value={reason} placeholder={cancel ? 'Why is the bill being cancelled?' : 'Why are the goods being returned?'} onChange={event => setReason(event.target.value)}/></label>
    </fieldset> : <div className="sale-review">
      <p>{quote.reason}</p>
      <ul>{quote.items.map(item => <li key={item.lineNumber}>{item.productName} · {qty(item.quantity)} {item.unitCode} · {item.restock ? 'Restore stock' : 'Keep out of stock'} · {inr(item.total)}</li>)}</ul>
      <p>Return value {inr(quote.total)} including {inr(quote.tax)} GST. Reduce balance by {inr(quote.balanceReduction)} and simulate a refund of {inr(quote.paymentRefund)}. Net sale {inr(quote.net)}.</p>
      <p>Confirmation permanently records this adjustment. No real money will move.</p>
    </div>}
    <div className="sales-actions">
      <button type="button" disabled={busy} className="button button-outline" onClick={onDismiss}>Close</button>
      {review && <button type="button" disabled={busy} className="button button-outline" onClick={() => { setReview(null); setError('') }}>Edit</button>}
      <button className="button button-dark" disabled={busy || !reason.trim() || (cancel ? !restockAll : !items.length)}>
        {busy ? 'Please wait…' : review ? (cancel ? 'Confirm cancellation' : 'Confirm return') : 'Review refund'}
      </button>
    </div>
  </form>
}

function Receipt({ sale }) {
  const local = sale.shop.stateCode === sale.supplyStateCode
  return <article className="invoice-card sale-receipt">
    <div className="sale-heading">
      <div><div className="eyebrow">DEMO RECEIPT</div><h1>{sale.number}</h1>
        <p>{stamp(sale.confirmedAt)} · Operator #{sale.operatorId}</p>
      </div>
      <span className="sale-badge" data-status={sale.status}>{sale.status}</span>
    </div>
    <div className="sale-info">
      <div><small>Shop</small><b>{sale.shop.name}</b><p>{sale.shop.state}</p></div>
      <div><small>Customer</small><b>{sale.customerName || 'Walk-in'}</b><p>Supply in {sale.supplyState}</p></div>
      <div><small>Simulated collections</small><b>{inr(sale.collected)}</b><p>Balance {inr(sale.due)}</p></div>
    </div>
    <div className="table-wrap"><table className="sale-items">
      <thead><tr><th>Item</th><th>Quantity</th><th>Base price</th><th>GST</th><th>Amount</th></tr></thead>
      <tbody>{sale.items.map(item => <tr key={item.lineNumber}>
        <td><b>{item.lineNumber}. {item.productName}</b><small>HSN {item.hsnCode}</small></td>
        <td>{qty(item.quantity)} {unit(item.unitCode)}</td>
        <td>{inr(item.baseUnitPrice)} / {unit(item.baseUnitCode)}</td>
        <td>{inr(item.tax)}<small>{qty(item.gstRate)}% {item.taxInclusive ? 'included' : 'extra'}</small></td>
        <td><strong>{inr(item.total)}</strong></td>
      </tr>)}</tbody>
    </table></div>
    <dl className="sales-sums">
      <div><dt>Taxable value</dt><dd>{inr(sale.taxable)}</dd></div>
      {local ? <><div><dt>CGST</dt><dd>{inr(sale.cgst)}</dd></div><div><dt>SGST</dt><dd>{inr(sale.sgst)}</dd></div></> : <div><dt>IGST</dt><dd>{inr(sale.igst)}</dd></div>}
      <div><dt>Total GST</dt><dd>{inr(sale.tax)}</dd></div>
      <div><dt>Original bill</dt><dd>{inr(sale.total)}</dd></div>
      <div><dt>Reversed value</dt><dd>{inr(sale.refunded)}</dd></div>
      <div><dt>Payment refunded</dt><dd>{inr(sale.refundedPayment)}</dd></div>
      <div><dt>Net sale</dt><dd>{inr(sale.net)}</dd></div>
    </dl>
    <section className="sale-event"><h3>Payment history</h3>
      <PaymentHistory payments={sale.payments}/>
      <p>Outstanding · {inr(sale.due)}</p>
    </section>
    {sale.reversals.map(event => <section className="sale-event" key={event.revision}>
      <h3>{event.kind === 'cancel' ? 'Cancellation' : 'Return'} #{event.revision} · {inr(event.total)} reversed</h3>
      <p>Balance reduction {inr(event.balanceReduction ?? 0)} · Simulated refund {inr(event.paymentRefund ?? event.total)}</p>
      <p>{stamp(event.recordedAt)} · {event.operatorName} · Includes {inr(event.tax)} GST</p>
      <p>{event.reason}</p>
      {event.items.map(item => <p key={item.lineNumber}>Line {item.lineNumber} · {item.productName} · {qty(item.quantity)} {item.unitCode} · {item.restock ? 'Restocked' : 'Kept out of stock'} · {inr(item.total)}</p>)}
    </section>)}
    <p className="sales-note">Local test receipt only. No real payment was processed. This document is not a tax invoice.</p>
  </article>
}

export default function SaleDetails({ id, manager, onBack }) {
  const [sale, setSale] = useState(null)
  const [error, setError] = useState('')
  const [action, setAction] = useState('')
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    setSale(null)
    fetch(`/api/sales/${id}`, { signal: controller.signal }).then(async response => {
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Cannot open bill.')
      if (!controller.signal.aborted) setSale(data)
    }).catch(reason => { if (!controller.signal.aborted) setError(reason.message) })
    return () => controller.abort()
  }, [id, revision])
  const finish = quote => {
    setNotice(`${quote.status} · Simulated refund ${inr(quote.paymentRefund)} recorded.`)
    setAction('')
    setRevision(r => r + 1)
  }
  return <div className="sales-history sale-detail">
    <div className="sales-toolbar">
      <button className="history-back" onClick={onBack}><ArrowLeft size={16}/> Sales History</button>
      {sale && <div className="sales-actions">
        <button className="button button-outline" onClick={() => window.print()}><Printer size={15}/> Print</button>
        <a className="button button-dark" href={`/api/sales/${id}/pdf`} download><Download size={15}/> Download PDF</a>
      </div>}
    </div>
    {error && <p role="alert" className="catalog-error">{error}</p>}
    {notice && <p role="status" className="catalog-notice">{notice}</p>}
    {!error && !sale && <p className="empty-state">Loading bill…</p>}
    {sale && <>
      <Receipt sale={sale}/>
      {manager && !action && Number(sale.due) > 0 && <CollectionForm sale={sale}
        onDone={() => { setNotice('Simulated payment recorded.'); setRevision(r => r + 1) }}/>}
      {manager && !action && ['Confirmed', 'Partially returned'].includes(sale.status) && <div className="sales-actions sale-tools">
        <button className="button button-outline" onClick={() => setAction('return')}><RotateCcw size={15}/> Return items</button>
        {sale.status === 'Confirmed' && <button className="button button-outline" onClick={() => setAction('cancel')}><XCircle size={15}/> Cancel bill</button>}
      </div>}
      {action && <ReversalForm sale={sale} kind={action} onDismiss={() => setAction('')} onDone={finish}/>}
    </>}
  </div>
}
