import { useState } from 'react'
import { ArrowUpRight, Trash2 } from 'lucide-react'
import './voiceProposal.css'

const readyToPrepare = proposal => proposal.intent === 'grocery_bill' && proposal.items.length > 0 &&
  proposal.items.every(item => item.productMatch && (proposal.operation === 'remove' ||
    ((item.unitMatch || (proposal.operation === 'set' && !item.unit)) &&
      /^\d+(?:\.\d{1,3})?$/.test(String(item.quantity)) && Number(item.quantity) > 0 && Number(item.quantity) <= 1000000))) &&
  (!proposal.customerName || proposal.customerMatch)

function repeatedQuantities(items) {
  const groups = new Map()
  for (const { productMatch, unitMatch, quantity } of items) {
    if (!productMatch || !unitMatch || !(Number(quantity) > 0)) continue
    const key = `${productMatch.id}-${unitMatch.id}`
    const group = groups.get(key) || { name: productMatch.name, unit: unitMatch.code, count: 0, total: 0 }
    group.count++
    group.total += Number(quantity)
    groups.set(key, group)
  }
  return Array.from(groups.values()).filter(group => group.count > 1)
}

function formatQuantity(total, unit) {
  const label = unit === 'l' ? 'L' : unit === 'packet' && total !== 1 ? 'packets' : unit
  return `${total.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ${label}`
}

export default function VoiceProposalReview({ proposal, onChange: setProposal, onPrepare, onManual, onOpenProducts }) {
  const [checked, setChecked] = useState(false)
  const skipped = proposal.unmatchedItems || []
  const repeated = repeatedQuantities(proposal.items)
  const removing = proposal.operation === 'remove'
  const setting = proposal.operation === 'set'
  const needsReview = repeated.length > 0 || proposal.clarifications.length > 0
  const ready = readyToPrepare(proposal)
  const onChange = update => {
    setChecked(false)
    setProposal(update)
  }

  const updateItem = (index, changes) => onChange(current => ({
    ...current,
    items: current.items.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item),
  }))

  const selectProduct = (index, productId, fromSkipped = false) => {
    const item = fromSkipped ? skipped[index] : proposal.items[index]
    const selected = item.productCandidates.find(candidate => String(candidate.id) === productId)
    if (!selected) return
    const unitCandidates = selected.unitCandidates || []
    const changes = {
      productMatch: { id: selected.id, name: selected.name },
      unitCandidates,
      unitMatch: unitCandidates.find(unit => [unit.code, unit.label].some(value => value.toLowerCase() === item.unit?.toLowerCase())) || null,
    }
    if (!fromSkipped) return updateItem(index, changes)
    onChange(current => ({
      ...current,
      items: [...current.items, { ...item, ...changes }],
      unmatchedItems: current.unmatchedItems.filter((_, i) => i !== index),
    }))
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

  return <>
    {skipped.length > 0 && <aside className="voice-skipped" role="status">
      <b>Skipped products ({skipped.length})</b>
      <p>These words didn’t match a single active product. They’re excluded from the bill. Edit the transcript to try again.</p>
      <ul>{skipped.map((item, index) => <li key={`${item.spokenName}-${index}`}>
        <span>{[item.quantity, item.unit, item.spokenName || 'Missing product name'].filter(Boolean).join(' ')}</span>
        {item.productCandidates.length > 0 && <label className="proposal-choice">Choose a match
          <select value="" onChange={event => selectProduct(index, event.target.value, true)}>
            <option value="">Keep skipped</option>
            {item.productCandidates.map(product => <option key={product.id} value={product.id}>{product.name}{product.sku ? ` · ${product.sku}` : ''}</option>)}
          </select>
        </label>}
      </li>)}</ul>
    </aside>}
    <section className="voice-proposal" aria-live="polite">
    <h3>{removing ? 'Remove from this bill' : setting ? 'Change quantity' : 'Proposed grocery bill'} <span>NOT SAVED</span></h3>
    {needsReview && <div className="proposal-clarifications">
      <b>Check the recording</b>
      <ul>
        {proposal.clarifications.map(question => <li key={question}>{question}</li>)}
        {repeated.map(group => <li key={`${group.name}-${group.unit}`}>
          {group.name} appears {group.count} times, totalling {formatQuantity(group.total, group.unit)}.
        </li>)}
      </ul>
      {repeated.length > 0 && <p>Remove any repeated lines you didn’t intend to order.</p>}
    </div>}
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
      <div className="proposal-row-heading">
        <div><b>{index + 1}. {item.spokenName || 'Missing product'}</b><small>Catalog match: {item.productMatch?.name || 'Choose a product'}</small></div>
        {!proposal.operation && <button type="button" className="proposal-remove" aria-label={`Remove line ${index + 1} ${item.spokenName}`}
          onClick={() => onChange(current => ({ ...current, items: current.items.filter((_, i) => i !== index) }))}>
          <Trash2 size={13}/> Remove
        </button>}
      </div>
      {item.productCandidates.length > 0 && <label className="proposal-choice">PRODUCT
        <select value={item.productMatch ? String(item.productMatch.id) : ''} onChange={event => selectProduct(index, event.target.value)}>
          <option value="">Choose a product…</option>
          {item.productCandidates.map(product => <option key={product.id} value={product.id}>{product.name}{product.sku ? ` · ${product.sku}` : ''}</option>)}
        </select>
      </label>}
      {!removing && <div className="proposal-item-edit"><label>QUANTITY<input type="number" min="0.001" max="1000000" step="0.001" value={item.quantity ?? ''} onChange={event => updateItem(index, { quantity: event.target.value })} /></label>
        {setting && !item.unit ? <p>Keep current unit</p> : <label>UNIT<select value={item.unitMatch ? String(item.unitMatch.id) : ''} onChange={event => selectUnit(index, event.target.value)} disabled={!item.productMatch}>
          <option value="">Choose a valid unit…</option>
          {(item.unitCandidates || []).map(unit => <option key={unit.id} value={unit.id}>{unit.label} ({unit.code})</option>)}
        </select></label>}</div>}
    </div>)}
    {!proposal.items.length && <p>No products to prepare. Edit the transcript above or add products manually in POS.</p>}
    {needsReview && ready && <label className="proposal-review-check">
      <input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)}/>
      I checked the products and quantities on all remaining lines.
    </label>}
    <p className="proposal-safety">{removing ? 'Remove this product from the current draft.' : setting ? 'Replace the current quantity for this product.' : 'Add these lines to the current draft.'} Save and confirm separately.</p>
    <button className="button button-dark" disabled={!ready || (needsReview && !checked)} onClick={onPrepare}>{removing ? 'Remove from draft' : setting ? 'Apply quantity' : 'Add to POS draft'} <ArrowUpRight size={15} /></button>
    {!ready && proposal.items.length > 0 && <p className="proposal-safety">Check each product, quantity, unit and customer. If a product is missing, edit the transcript and interpret again.</p>}
    {skipped.length > 0 && onOpenProducts && <button className="button button-outline" onClick={onOpenProducts}>Open Products to add missing item <ArrowUpRight size={15} /></button>}
    <button className="button button-outline" onClick={onManual}>Open POS Billing manually <ArrowUpRight size={15} /></button>
    </section>
  </>
}
