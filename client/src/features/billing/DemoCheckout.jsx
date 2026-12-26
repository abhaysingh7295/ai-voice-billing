import { PaymentHistory } from '../payments/PaymentEditor.jsx'
import { inr } from '../../shared/currency.js'
import { useEffect, useState } from 'react'
import { AlertCircle, Check, RefreshCw } from 'lucide-react'
import './demoCheckout.css'


export function useDemoPreview(input) {
  const payload = input && JSON.stringify(input)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!payload) { setResult(null); return }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/invoices/drafts/preview', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: payload, signal: controller.signal,
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Unable to preview this bill.')
        if (!controller.signal.aborted) setResult({ payload, revision, data })
      } catch (error) {
        if (!controller.signal.aborted) setResult({ payload, revision, error: error.message })
      }
    }, 180)
    return () => { clearTimeout(timer); controller.abort() }
  }, [payload, revision])

  // An earlier response must never authorize the current cart.
  const current = payload && result?.payload === payload && result.revision === revision ? result : null
  return { preview: current?.data, previewError: current?.error, refreshPreview: () => setRevision(v => v + 1) }
}

function TaxSummary({ bill }) {
  const local = bill.supplyStateCode === bill.shop.stateCode
  return <dl className="demo-totals">
    <div><dt>Taxable value</dt><dd>{inr(bill.taxable)}</dd></div>
    {local ? <>
      <div><dt>CGST</dt><dd>{inr(bill.cgst)}</dd></div>
      <div><dt>SGST</dt><dd>{inr(bill.sgst)}</dd></div>
    </> : <div><dt>IGST</dt><dd>{inr(bill.igst)}</dd></div>}
    <div><dt>Total GST</dt><dd>{inr(bill.tax)}</dd></div>
    <div className="demo-grand-total"><dt>Bill total</dt><dd>{inr(bill.total)}</dd></div>
  </dl>
}

export function DemoPreview({ preview, previewError, supplyStateCode, onSupplyChange, onRefresh, busy, saved }) {
  return <section className="demo-quote" aria-label="Demo GST preview">
    <div className="demo-quote-title">
      <b>Demo checkout</b>
      <button type="button" onClick={onRefresh} disabled={busy} aria-label="Refresh tax and stock"><RefreshCw size={13}/> Refresh</button>
    </div>
    <label>Place of supply
      <select value={supplyStateCode} disabled={busy} onChange={event => onSupplyChange(event.target.value)}>
        <option value="27">Maharashtra · Local</option>
        <option value="29">Karnataka · Interstate</option>
      </select>
    </label>
    <div aria-live="polite">
      {previewError ? <p className="demo-issue"><AlertCircle size={15}/>{previewError}</p>
        : !preview ? <p>Checking GST and stock…</p> : <>
          <TaxSummary bill={preview.bill}/>
          {preview.blockers.map(message => <p className="demo-issue" key={message}><AlertCircle size={15}/>{message}</p>)}
          {!preview.blockers.length && <p className="demo-available"><Check size={14}/> Stock available for all items</p>}
          <p>Sample rates for a Maharashtra shop. {saved
            ? 'Confirming records a simulated payment and deducts demo stock.'
            : 'Save the draft to review it for confirmation.'}</p>
        </>}
    </div>
  </section>
}

export function DemoReceipt({ receipt }) {
  return <section className="invoice-card demo-receipt">
    <div className="table-heading"><div>
      <h2>Demo bill {receipt.number}</h2>
      <p>{new Date(receipt.confirmedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
    </div><span className="pos-draft-status">{receipt.status || 'Confirmed'}</span></div>
    <div className="demo-receipt-body">
      <b>{receipt.shop.name}</b>
      <p>{receipt.customerName || 'Walk-in'} · Supply in {receipt.supplyState}</p>
      {receipt.items.map(item => <div className="demo-receipt-line" key={item.lineNumber}>
        <b>{item.productName}</b><strong>{inr(item.total)}</strong>
        <small>{item.quantity} {item.unitCode} · HSN {item.hsnCode} · GST {item.gstRate}% ({inr(item.tax)})</small>
      </div>)}
      <TaxSummary bill={receipt}/>
    <p>At checkout · Paid {inr(receipt.payment.amount)} · Balance {inr(receipt.payment.balance)}</p>
    <PaymentHistory payments={receipt.payment.parts ?? [{ method: 'cash', amount: receipt.payment.amount }]}/>
    <p>See Sales History for subsequent payments, returns and current balance.</p>
      <p>For local testing only. No money was collected.</p>
    </div>
  </section>
}
