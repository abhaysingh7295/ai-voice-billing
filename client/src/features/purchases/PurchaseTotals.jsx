import { inr } from '../../shared/currency.js'

export default function PurchaseTotals({ record }) {
  return <div className="purchase-totals">
    <strong>{record.supplier} · {record.invoiceNumber}</strong>
    {record.items.map(line => <div key={line.lineNumber}>
      <b>{line.productName}</b>{line.batch && ' · Batch ' + line.batch}
      <p>{line.quantity} {line.unitCode} × {inr(line.rate)} {!record.kind && '− ' + inr(line.discount)} · GST {line.gstRate}% · {inr(line.total)}</p>
      <small>Stock {record.kind ? '−' : '+'}{Number(line.quantityBase)} {line.baseUnitCode}</small>
    </div>)}
    <p>Taxable {inr(record.taxable)} · CGST {inr(record.cgst)} · SGST {inr(record.sgst)} · IGST {inr(record.igst)}</p>
    {!record.kind && <p>Charges {inr(record.fees)} · Paid {inr(record.paid)}</p>}
    <strong>{record.kind ? 'Reversal' : 'Invoice total'} {inr(record.total)}</strong>
    {record.net && <p>Net purchase {inr(record.net)}</p>}
    <p>Due {inr(record.due)} · Supplier credit {inr(record.credit)}</p>
  </div>
}
