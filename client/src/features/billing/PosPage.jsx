import { PaymentEditor } from '../payments/PaymentEditor.jsx'
import { useEffect, useRef, useState } from 'react'
import { applyVoiceLines } from '../voice/voiceCart.js'
import { AlertCircle, Check, CirclePlus, Package, Search, Trash2 } from 'lucide-react'

import { inr } from '../../shared/currency.js'
import { DemoPreview, DemoReceipt, useDemoPreview } from './DemoCheckout.jsx'

const moneyCents = value => {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(value))
  return match ? BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || 0) : null
}
const quantityMilli = value => {
  const match = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(String(value))
  if (!match) return null
  const milli = BigInt(match[1]) * 1000n + BigInt((match[2] || '').padEnd(3, '0') || 0)
  return milli > 0n ? milli : null
}
const factorMicros = value => {
  const match = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(String(value))
  return match ? BigInt(match[1]) * 1000000n + BigInt((match[2] || '').padEnd(6, '0') || 0) : null
}
function calculateDraftLineCents(line) {
  const price = moneyCents(line.baseUnitPrice ?? line.sellingPrice)
  const quantity = quantityMilli(line.quantity)
  const baseUnitId = line.baseUnitId
  let factor = baseUnitId != null && String(line.unitId) === String(baseUnitId) ? 1000000n : null
  if (String(line.unitId) === String(line.savedUnitId)) factor = factorMicros(line.conversionToBase)
  if (factor == null) {
    const conversion = (line.conversions || []).find(item => String(item.unitId ?? item.id) === String(line.unitId))
    factor = factorMicros(conversion?.conversionToBase ?? conversion?.factor)
  }
  if (price == null || quantity == null || factor == null) return null
  const rawCents = price * quantity * factor
  return (rawCents + 500000000n) / 1000000000n
}
const formatCents = cents => cents == null ? '—' : inr(`${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`)
function calculateDraftSubtotal(lines) {
  let subtotal = 0n
  for (const line of lines) {
    const cents = calculateDraftLineCents(line)
    if (cents == null) return null
    subtotal += cents
  }
  return subtotal
}

function cartInput({ customerId, customerName, items }) {
  return {
    customerId: customerId ?? null, customerName: customerId ? null : customerName?.trim() || null,
    items: items.map(line => ({ productId: line.productId, unitId: Number(line.unitId), quantity: line.quantity })),
  }
}

export default function PosPage({ owner, voiceProposal = null, onVoiceProposalLoaded = () => {}, onTypeCommand, voiceControls }) {
  const [paymentPlan, setPaymentPlan] = useState()
  const [products, setProducts] = useState([])
  const [search, setSearch] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerId, setCustomerId] = useState(null)
  const [customerMatches, setCustomerMatches] = useState([])
  const [customerSearchOpen, setCustomerSearchOpen] = useState(false)
  const [lines, setLines] = useState([])
  useEffect(() => { setPaymentPlan(undefined) }, [customerId])
  useEffect(() => { if (!lines.length) setPaymentPlan(undefined) }, [lines.length])
  const [draft, setDraft] = useState(null)
  const [savedDrafts, setSavedDrafts] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const idempotencyKey = useRef(null)
  const [receipts, setReceipts] = useState([])
  const [supplyStateCode, setSupplyStateCode] = useState('27')
  const [confirming, setConfirming] = useState(false)
  const [receipt, setReceipt] = useState(null)
  const busy = loading || confirming
  const editable = !busy && !receipt && (!draft || draft.status === 'open')
  const input = cartInput({ customerId, customerName, items: lines })
  const saved = draft?.status === 'open' && JSON.stringify(input) === JSON.stringify(cartInput(draft))
  const validLines = lines.length > 0 && lines.every(line => quantityMilli(line.quantity) != null)
  const canPreview = !receipt && (!draft || draft.status === 'open') && validLines
  const { preview, previewError, refreshPreview } = useDemoPreview(canPreview ? {
    ...(saved ? { draftId: draft.id, expectedVersion: draft.version } : input), supplyStateCode, paymentPlan,
  } : null)

  const startNew = () => {
    setPaymentPlan(undefined)
    setDraft(null); setReceipt(null); setLines([]); setCustomerName(''); setCustomerId(null)
    setNotice(''); setError(''); setSupplyStateCode('27'); setCustomerSearchOpen(false)
    idempotencyKey.current = null
  }

  const loadSaved = (result, keepPayment = false) => {
    if (!keepPayment) setPaymentPlan(undefined)
    setDraft(result)
    setCustomerName(result.customerName || '')
    setCustomerId(result.customerId ?? null)
    setCustomerSearchOpen(false)
    setReceipt(result.receipt ?? null)
    setLines(result.items.map(line => {
      const product = products.find(candidate => String(candidate.id) === String(line.productId))
        || lines.find(candidate => String(candidate.productId) === String(line.productId))
      return {
        ...line, savedUnitId: line.unitId, baseUnitId: product?.baseUnitId ?? null,
        baseUnitCode: product?.baseUnitCode || line.unitCode, baseUnitLabel: product?.baseUnitLabel || line.unitLabel,
        conversions: product?.conversions || [],
      }
    }))
  }

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/products?search=${encodeURIComponent(search)}`, { signal: controller.signal })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Could not load products.')
        setProducts(result)
      } catch (reason) { if (reason.name !== 'AbortError') setError(reason.message) }
    }, 180)
    return () => { clearTimeout(timer); controller.abort() }
  }, [search])

  useEffect(() => {
    if (!customerSearchOpen || customerId || customerName.trim().length < 2) { setCustomerMatches([]); return }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/customers?search=${encodeURIComponent(customerName)}`, { signal: controller.signal })
        const result = await response.json()
        if (response.ok) setCustomerMatches(result)
      } catch (reason) { if (reason.name !== 'AbortError') setCustomerMatches([]) }
    }, 180)
    return () => { clearTimeout(timer); controller.abort() }
  }, [customerName, customerId, customerSearchOpen])

  const refreshDrafts = async () => {
    try {
      const response = await fetch('/api/invoices/drafts?status=open')
      if (response.ok) setSavedDrafts(await response.json())
      const history = await fetch('/api/invoices/drafts?status=confirmed')
      if (history.ok) setReceipts((await history.json()).map(item => item.receipt).filter(Boolean))
    } catch { /* Keep the local draft editor usable when draft-list refresh fails. */ }
  }
  useEffect(() => { refreshDrafts() }, [])

  useEffect(() => {
    if (!voiceProposal) return
    let cancelled = false
    const loadProposal = async () => {
      setLoading(true); setError(''); setNotice('')
      try {
        if (!editable) throw new Error('Open an editable bill before applying a voice command.')
        const operation = voiceProposal.operation || 'add'
        if (voiceProposal.intent !== 'grocery_bill' || !voiceProposal.items?.length || voiceProposal.items.some(item =>
          !item.productMatch || (operation !== 'remove' && (!quantityMilli(item.quantity) || (!item.unitMatch && (operation === 'add' || item.unit))))) ||
          (voiceProposal.customerName && !voiceProposal.customerMatch)) {
          throw new Error('This proposal still has unresolved details. Resolve them before loading it into POS.')
        }
        const resolved = await Promise.all(voiceProposal.items.map(async item => {
          const response = await fetch(`/api/products/${encodeURIComponent(item.productMatch.id)}`)
          const product = await response.json()
          if (!response.ok) throw new Error(product.error || `Could not load ${item.productMatch.name} from the catalog.`)
          if (!product.isActive) throw new Error('That product is no longer available.')
          if (operation !== 'add' && !item.unitMatch) return { productId: product.id, quantity: String(item.quantity) }
          const unit = item.unitMatch
          const validUnit = String(product.baseUnitId) === String(unit.id) || product.conversions?.some(conversion => String(conversion.unitId) === String(unit.id))
          if (!validUnit) throw new Error(`${product.name} or its selected unit is no longer available. Choose it manually in POS.`)
          return {
            productId: product.id, productName: product.name, quantity: String(item.quantity), unitId: String(unit.id),
            unitCode: unit.code, unitLabel: unit.label, baseUnitId: product.baseUnitId,
            baseUnitCode: product.baseUnitCode, baseUnitLabel: product.baseUnitLabel,
            sellingPrice: product.sellingPrice, conversions: product.conversions || [],
          }
        }))
        if (cancelled) return
        const next = applyVoiceLines(lines, resolved, operation)
        setLines(next)
        if (voiceProposal.customerMatch) {
          setCustomerId(voiceProposal.customerMatch.id)
          setCustomerName(voiceProposal.customerMatch.name)
          setCustomerSearchOpen(false)
        }
        idempotencyKey.current = null
        setNotice('Voice command applied to the editor. Review and save your changes.')
      } catch (reason) {
        if (!cancelled) setError(reason.message || 'Could not load the voice proposal.')
      } finally {
        if (!cancelled) { setLoading(false); onVoiceProposalLoaded(null) }
      }
    }
    loadProposal()
    return () => { cancelled = true }
  }, [voiceProposal, onVoiceProposalLoaded])

  const addProduct = product => {
    setError(''); setNotice('')
    setLines(current => [...current, { productId: product.id, productName: product.name, quantity: '1', unitId: product.baseUnitId, baseUnitId: product.baseUnitId, baseUnitCode: product.baseUnitCode, baseUnitLabel: product.baseUnitLabel, sellingPrice: product.sellingPrice, conversions: product.conversions || [] }])
  }
  const updateLine = (index, key, value) => setLines(current => current.map((line, lineIndex) => lineIndex === index ? { ...line, [key]: value } : line))
  const saveDraft = async () => {
    if (!lines.length) { setError('Add at least one product to create a draft.'); return }
    setLoading(true); setError(''); setNotice('')
    try {
      const editing = Boolean(draft)
      if (!editing && idempotencyKey.current?.cart !== JSON.stringify(input)) {
        idempotencyKey.current = { key: crypto.randomUUID(), cart: JSON.stringify(input) }
      }
      const response = await fetch(editing ? `/api/invoices/drafts/${draft.id}` : '/api/invoices/drafts', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', ...(editing ? {} : { 'Idempotency-Key': idempotencyKey.current.key }) },
        body: JSON.stringify({ ...input, ...(editing ? { expectedVersion: draft.version } : {}) }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not save draft.')
      loadSaved(result, true)
      setNotice(editing ? 'Draft changes saved.' : 'Draft saved. Review the bill before confirming.')
      refreshDrafts()
    } catch (reason) { setError(reason.message || 'Could not save draft.') }
    finally { setLoading(false) }
  }
  const confirmBill = async () => {
    if (!editable || !saved || !preview?.confirmationReady) return
    setConfirming(true); setError(''); setNotice('')
    try {
      const response = await fetch(`/api/invoices/drafts/${draft.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `demo-${preview.previewId}` },
        body: JSON.stringify({
          confirmDemo: true, expectedVersion: draft.version, previewId: preview.previewId,
          supplyStateCode, paymentPlan, paymentMethod: paymentPlan ? 'demo-plan' : 'demo-cash',
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        if (response.status === 409) refreshPreview()
        throw new Error(result.error || 'Could not confirm this demo bill.')
      }
      setReceipt(result.receipt)
      setNotice(`Demo bill ${result.receipt.number} confirmed. Demo stock updated.`)
      refreshDrafts()
    } catch (reason) {
      setError(reason.message || 'Check recent bills or retry the same confirmation.')
    } finally { setConfirming(false) }
  }

  const cancelDraft = async () => {
    if (!draft) return
    setLoading(true); setError('')
    try {
      const response = await fetch(`/api/invoices/drafts/${draft.id}/cancel`, { method: 'POST' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not cancel draft.')
      loadSaved(result); setNotice('Draft cancelled. No invoice or stock changes were made.')
      refreshDrafts()
    } catch (reason) { setError(reason.message || 'Could not cancel draft.') }
    finally { setLoading(false) }
  }
  const resumeDraft = async publicId => {
    setLoading(true); setError(''); setNotice('')
    try {
      const response = await fetch(`/api/invoices/drafts/${publicId}`)
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load draft.')
      loadSaved(result)
      setNotice('Open server draft loaded for review.')
    } catch (reason) { setError(reason.message || 'Could not load draft.') }
    finally { setLoading(false) }
  }

  return <div className="catalog-page pos-page">
    <div className="greeting-row">
      <div><div className="eyebrow"><span className="eyebrow-dot"/> BILLING</div>
        <h1>POS Billing</h1><p className="subhead">Save a draft to review it before checkout.</p></div>
      <div className="catalog-header-actions">
        {editable && <button type="button" className="button button-outline" disabled={busy || !onTypeCommand} onClick={onTypeCommand}>Type command</button>}
        {(draft || receipt) && <button className="button button-outline" disabled={busy} onClick={startNew}>Start another draft</button>}
        {!receipt && <div className="pos-draft-status">{draft ? `Draft · ${draft.status} · v${draft.version}${draft.status === 'open' && !saved ? ' · unsaved changes' : ''}` : 'Unsaved draft'}</div>}
      </div>
    </div>
    {voiceControls}
    {notice && (receipt || !draft || saved || draft.status !== 'open') && <div className="catalog-notice"><Check size={16}/>{notice}</div>}{error && <div className="catalog-error" role="alert"><AlertCircle size={16}/>{error}</div>}
    <div className="pos-layout">
      <section className="invoice-card pos-products"><div className="table-heading"><div><h2>Products</h2><p>Choose a catalog item to add it to this draft.</p></div><label className="search-box"><Search size={16}/><input aria-label="Search products" placeholder="Search by name, SKU, barcode" value={search} onChange={event => setSearch(event.target.value)}/></label></div>
        <div className="pos-product-list">{products.map(product => <button className="pos-product" key={product.id} disabled={!editable} onClick={() => addProduct(product)}><span className="product-thumb"><Package size={16}/></span><span><b>{product.name}</b><small>{product.sku || product.barcode || 'Catalog product'} · {inr(product.sellingPrice)} / {product.baseUnitCode}</small></span><CirclePlus size={17}/></button>)}{!products.length && <div className="empty-state">No matching active products.</div>}</div>
      </section>
      {receipt ? <DemoReceipt receipt={receipt}/> : <section className="invoice-card pos-cart"><div className="table-heading"><div><h2>Bill draft <span className="total-pill">{lines.length}</span></h2><p>Review product, unit, and quantity.</p></div></div>
        {!draft && !lines.length && <>
          {savedDrafts.length > 0 && <div className="pos-resume">
            <b>Resume an open draft</b>
            {savedDrafts.map(item => <button key={item.id} onClick={() => resumeDraft(item.id)} disabled={busy}>
              <span>{item.customerName || 'Walk-in'} · {item.items.length} items</span><small>{inr(item.subtotal)} subtotal</small>
            </button>)}
          </div>}
          {receipts.length > 0 && <details className="pos-resume">
            <summary>Recent demo bills</summary>
            {receipts.map(item => <button key={item.number} disabled={busy} onClick={() => setReceipt(item)}>
              <span>{item.number} · {item.customerName || 'Walk-in'} · {item.status || 'Confirmed'}</span><small>{inr(item.total)}</small>
            </button>)}
          </details>}
        </>}
        <label className="pos-customer">CUSTOMER NAME (OPTIONAL)<input value={customerName} onFocus={() => setCustomerSearchOpen(true)} onChange={event => { setCustomerName(event.target.value); setCustomerId(null); setCustomerSearchOpen(true) }} placeholder="Leave blank for walk-in" disabled={!editable}/>{customerId && <small>Existing customer selected. Editing this name switches to a walk-in snapshot.</small>}{editable && customerSearchOpen && customerMatches.length > 0 && !customerId && <span className="pos-customer-results">{customerMatches.map(customer => <button type="button" key={customer.id} onClick={() => { setCustomerId(customer.id); setCustomerName(customer.name); setCustomerMatches([]); setCustomerSearchOpen(false) }}><b>{customer.name}</b><small>{customer.mobile || customer.email || 'Customer record'}</small></button>)}</span>}</label>
        <div className="pos-lines">{lines.map((line, index) => {
          const checked = preview?.bill.items[index]
          const stock = preview?.stock.find(entry => entry.productId === line.productId)
          const conversions = (line.conversions || []).map(conversion => ({
            id: conversion.unitId ?? conversion.id,
            code: conversion.unitCode ?? conversion.code,
            label: conversion.unitLabel ?? conversion.label,
          })).filter(unit => unit.id != null && unit.code && unit.label)
          const baseUnit = { id: line.baseUnitId || line.unitId, code: line.baseUnitCode || line.unitCode, label: line.baseUnitLabel || line.unitLabel }
          const units = [baseUnit, ...conversions.filter(unit => String(unit.id) !== String(baseUnit.id))]
          if (line.savedUnitId && !units.some(unit => String(unit.id) === String(line.savedUnitId))) {
            units.push({ id: line.savedUnitId, code: line.unitCode, label: line.unitLabel })
          }
          return <article className="pos-line" key={`${line.productId}-${index}`}>
            <div className="pos-line-heading">
              <b>{line.productName}</b>
              {editable && <button aria-label={`Remove ${line.productName}`} onClick={() => setLines(current => current.filter((_, lineIndex) => lineIndex !== index))}><Trash2 size={15}/></button>}
            </div>
            <div className="pos-line-controls">
              <label>Qty<input type="number" min="0.001" step="0.001" value={line.quantity} onChange={event => updateLine(index, 'quantity', event.target.value)} disabled={!editable}/></label>
              <label>Unit<select value={line.unitId} onChange={event => updateLine(index, 'unitId', event.target.value)} disabled={!editable}>
                {units.map(unit => <option key={unit.id} value={unit.id}>{unit.label} ({unit.code})</option>)}
              </select></label>
              <span>{checked ? inr(checked.lineTotal) : formatCents(calculateDraftLineCents(line))}</span>
            </div>
            {checked && <div className="pos-line-tax">
              <span>GST {checked.gstRate}% {checked.taxInclusive ? 'included' : 'extra'} · {inr(checked.tax)}</span>
              {stock && <span>{stock.available} {stock.unit} in stock</span>}
            </div>}
          </article>
        })}{!lines.length && <div className="empty-state">Add products to start a bill.</div>}</div>
        <div className="pos-total"><span>Items subtotal</span><b>{preview ? inr(preview.bill.subtotal) : formatCents(calculateDraftSubtotal(lines))}</b></div>
        {canPreview && <DemoPreview preview={preview} previewError={previewError} saved={saved} busy={busy}
          supplyStateCode={supplyStateCode} onSupplyChange={setSupplyStateCode} onRefresh={refreshPreview}/>}
        {canPreview && (preview || paymentPlan) && <PaymentEditor bill={preview?.bill} plan={paymentPlan} onChange={setPaymentPlan}
          allowCredit={owner && !!customerId} busy={busy}/>}
        {lines.length > 0 && !validLines && <div className="pos-warning">Enter a positive quantity with up to three decimal places.</div>}
        {(!draft || draft.status === 'open') && <>
          <div className="pos-actions">
            <button className="button button-outline" onClick={cancelDraft} disabled={!draft || busy}>Cancel draft</button>
            <button className="button button-dark" onClick={saveDraft} disabled={busy || !validLines}>
              {loading ? 'Please wait…' : draft ? 'Save changes' : 'Save draft'}
            </button>
          </div>
          {preview && <button className="button button-dark demo-confirm" disabled={busy || !saved || !preview.confirmationReady} onClick={confirmBill}>
            {confirming ? 'Confirming…' : `Confirm demo bill · ${inr(preview.bill.total)}`}
          </button>}
        </>}
      </section>}
    </div>
  </div>
}
