import { ArrowUpRight } from 'lucide-react'
import './voiceProposal.css'

const readyToPrepare = proposal => proposal.intent === 'grocery_bill' && proposal.items.length > 0 &&
  proposal.items.every(item => item.productMatch && item.unitMatch && Number.isFinite(Number(item.quantity)) && Number(item.quantity) > 0) &&
  (!proposal.customerName || proposal.customerMatch)

export default function VoiceProposalReview({ proposal, onChange, onPrepare, onManual }) {
  const updateItem = (index, changes) => onChange(current => ({
    ...current,
    items: current.items.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item),
  }))

  const selectProduct = (index, productId) => {
    const item = proposal.items[index]
    const selected = item.productCandidates.find(candidate => String(candidate.id) === productId)
    if (!selected) return
    updateItem(index, {
      productMatch: { id: selected.id, name: selected.name },
      unitCandidates: selected.unitCandidates || [],
      unitMatch: String(item.productMatch?.id) === String(selected.id) ? item.unitMatch : null,
    })
  }

  const selectUnit = (index, unitId) => {
    const item = proposal.items[index]
    const selected = (item.unitCandidates || []).find(unit => String(unit.id) === unitId)
    updateItem(index, { unitMatch: selected ? { id: selected.id, code: selected.code, label: selected.label } : null })
  }

  const chooseCustomer = value => {
    if (value === '__walkin') onChange(current => ({ ...current, customerName: null, customerMatch: null }))
    else {
      const selected = proposal.customerCandidates.find(customer => String(customer.id) === value)
      if (selected) onChange(current => ({ ...current, customerName: selected.name, customerMatch: selected }))
      else onChange(current => ({ ...current, customerMatch: null }))
    }
  }

  return <section className="voice-proposal" aria-live="polite">
    <h3>Proposed grocery bill <span>NOT SAVED</span></h3>
    {(proposal.customerName || proposal.customerCandidates.length > 0) && <>
      <p><b>Customer said:</b> {proposal.customerName || 'Walk-in selected'}{proposal.customerMatch ? ` · matched ${proposal.customerMatch.name}` : ''}</p>
      <label className="proposal-choice">CUSTOMER
        <select value={proposal.customerMatch ? String(proposal.customerMatch.id) : proposal.customerName ? '' : '__walkin'} onChange={event => chooseCustomer(event.target.value)}>
          <option value="">Choose a customer…</option>
          {proposal.customerCandidates.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
          <option value="__walkin">Use walk-in customer</option>
        </select>
      </label>
    </>}
    {proposal.items.map((item, index) => <div className="proposal-item" key={`${item.spokenName}-${index}`}>
      <div><b>{item.spokenName}</b><small>Catalog match: {item.productMatch?.name || 'Choose a product'}</small></div>
      {item.productCandidates.length > 0 && <label className="proposal-choice">PRODUCT
        <select value={item.productMatch ? String(item.productMatch.id) : ''} onChange={event => selectProduct(index, event.target.value)}>
          <option value="">Choose a product…</option>
          {item.productCandidates.map(product => <option key={product.id} value={product.id}>{product.name}{product.sku ? ` · ${product.sku}` : ''}</option>)}
        </select>
      </label>}
      <div className="proposal-item-edit"><label>QUANTITY<input type="number" min="0.001" max="1000000" step="0.001" value={item.quantity ?? ''} onChange={event => updateItem(index, { quantity: event.target.value })} /></label>
        <label>UNIT<select value={item.unitMatch ? String(item.unitMatch.id) : ''} onChange={event => selectUnit(index, event.target.value)} disabled={!item.productMatch}>
          <option value="">Choose a valid unit…</option>
          {(item.unitCandidates || []).map(unit => <option key={unit.id} value={unit.id}>{unit.label} ({unit.code})</option>)}
        </select></label></div>
    </div>)}
    {proposal.clarifications.length > 0 && <div className="proposal-clarifications"><b>Review prompts</b><ul>{proposal.clarifications.map((question, index) => <li key={index}>{question}</li>)}</ul></div>}
    <p className="proposal-safety">Correct or confirm every selection above. Preparing transfers the proposal to an editable unsaved POS draft; nothing is persisted until you explicitly save it, and a bill is never confirmed here.</p>
    <button className="button button-dark" disabled={!readyToPrepare(proposal)} onClick={onPrepare}>Prepare draft in POS <ArrowUpRight size={15} /></button>
    {!readyToPrepare(proposal) && <p className="proposal-safety">Resolve each product, quantity, unit, and mentioned customer, or explicitly select walk-in. If no catalog candidate is listed, enter that item manually in POS.</p>}
    <button className="button button-outline" onClick={onManual}>Open POS Billing manually <ArrowUpRight size={15} /></button>
  </section>
}
