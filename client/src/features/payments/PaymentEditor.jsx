import { useState } from 'react'
import { inr } from '../../shared/currency.js'
import { requestJson } from '../../shared/api.js'
import './payments.css'

const methods = { cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank transfer' }
const line = (amount = '', method = 'cash') => ({ method, amount, reference: '' })

function Tender({ value, onChange }) {
  return <div className="tender-fields">
    <label>Method<select value={value.method} onChange={e => onChange({ ...value, method: e.target.value })}>
      {Object.entries(methods).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
    </select></label>
    <label>Amount ₹<input type="number" min="0.01" step="0.01" required value={value.amount}
      onChange={e => onChange({ ...value, amount: e.target.value })}/></label>
    <label>Reference (optional)<input maxLength={80} placeholder="Demo reference only" value={value.reference}
      onChange={e => onChange({ ...value, reference: e.target.value })}/></label>
  </div>
}

export function PaymentEditor({ bill, plan, onChange, allowCredit, busy }) {
  const parts = plan?.parts ?? [line(bill?.total)]
  const update = changes => onChange({ ...plan, parts, ...changes })
  return <fieldset className="demo-payments" disabled={busy}>
    <legend>Demo payment</legend>
    <p>Simulated only. Never enter card numbers or PINs.</p>
    {parts.map((part, i) => <div key={i}>
      <Tender value={part} onChange={value => update({ parts: parts.map((row, index) => i === index ? value : row) })}/>
      {(parts.length > 1 || plan?.credit) && <button type="button" className="history-back"
        onClick={() => update({ parts: parts.filter((_, index) => i !== index) })}>Remove payment {i + 1}</button>}
    </div>)}
    <div className="payment-buttons">
      {parts.length < 5 && <button type="button" className="button button-outline" disabled={!bill}
        onClick={() => update({ parts: [...parts, line('', 'upi')] })}>Split payment</button>}
      {plan && <button type="button" className="button button-outline" onClick={() => onChange(undefined)}>Reset to cash</button>}
    </div>
    {allowCredit && <label><input type="checkbox" checked={!!plan?.credit}
      onChange={e => update({ credit: e.target.checked })}/> Approve unpaid balance for this customer</label>}
    {bill && (!plan || bill.payment) && <strong>Paid {inr(bill.payment?.amount ?? bill.total)} · Due {inr(bill.payment?.balance ?? 0)}</strong>}
  </fieldset>
}

export function PaymentHistory({ payments }) {
  return payments.map((item, index) => <p key={index}>
    {methods[item.method]} · {inr(item.amount)} {item.reference && ' · ' + item.reference}
    {item.recordedAt && ' · ' + new Date(item.recordedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
    {item.operatorName && ' · ' + item.operatorName}
  </p>)
}

export function CollectionForm({ sale, onDone }) {
  const [payment, setPayment] = useState(() => line(sale.due))
  const [key, setKey] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    if (!key) { setKey(crypto.randomUUID()); return }
    setBusy(true)
    try {
      await requestJson(`/api/sales/${sale.id}/payments`, {
        method: 'POST', key, body: { ...payment, expectedDue: sale.due, confirm: true },
      })
      onDone()
    } catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  return <form onSubmit={submit}>
    <fieldset className="demo-payments" disabled={busy}>
      <legend>Collect demo balance · {inr(sale.due)} due</legend>
      <p>Simulation only. Use a test reference and no account details.</p>
      <Tender value={payment} onChange={value => { setPayment(value); setKey(null); setError('') }}/>
      {error && <p role="alert">{error}</p>}
      <button className="button button-dark">{key ? 'Confirm simulated payment of ' + inr(payment.amount) : 'Review payment'}</button>
    </fieldset>
  </form>
}
