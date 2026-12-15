import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, CirclePlus, Package, Search, Trash2 } from 'lucide-react'

const inr = amount => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(amount || 0))

export default function PosPage({ voiceProposal = null, onVoiceProposalLoaded = () => {} }) {
  const [products, setProducts] = useState([])
  const [search, setSearch] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerId, setCustomerId] = useState(null)
  const [lines, setLines] = useState([])
  const [draft, setDraft] = useState(null)
  const [savedDrafts, setSavedDrafts] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const idempotencyKey = useRef(null)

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

  const refreshDrafts = async () => {
    try {
      const response = await fetch('/api/invoices/drafts?status=open')
      if (response.ok) setSavedDrafts(await response.json())
    } catch { /* Keep the local draft editor usable when draft-list refresh fails. */ }
  }
  useEffect(() => { refreshDrafts() }, [])

  useEffect(() => {
    if (!voiceProposal) return
    let cancelled = false
    const loadProposal = async () => {
      setLoading(true); setError(''); setNotice('')
      try {
        if (voiceProposal.intent !== 'grocery_bill' || !voiceProposal.items?.length || voiceProposal.items.some(item => !item.productMatch || item.quantity == null || !item.unitMatch) || (voiceProposal.customerName && !voiceProposal.customerMatch)) {
          throw new Error('This proposal still has unresolved details. Resolve them before loading it into POS.')
        }
        const resolved = await Promise.all(voiceProposal.items.map(async item => {
          const response = await fetch(`/api/products/${encodeURIComponent(item.productMatch.id)}`)
          const product = await response.json()
          if (!response.ok) throw new Error(product.error || `Could not load ${item.productMatch.name} from the catalog.`)
          const unit = { id: item.unitMatch.id, code: item.unitMatch.code, label: item.unitMatch.label }
          const validUnit = String(product.baseUnitId) === String(unit.id) || product.conversions?.some(conversion => String(conversion.unitId) === String(unit.id))
          if (!validUnit || !product.isActive) throw new Error(`${product.name} or its selected unit is no longer available. Choose it manually in POS.`)
          return {
            productId: product.id, productName: product.name, quantity: String(item.quantity), unitId: String(unit.id),
            unitCode: unit.code, unitLabel: unit.label, baseUnitId: product.baseUnitId,
            baseUnitCode: product.baseUnitCode, baseUnitLabel: product.baseUnitLabel,
            sellingPrice: product.sellingPrice, conversions: product.conversions || [],
          }
        }))
        if (cancelled) return
        setDraft(null); idempotencyKey.current = null
        setLines(resolved)
        setCustomerId(voiceProposal.customerMatch?.id ?? null)
        setCustomerName(voiceProposal.customerMatch?.name ?? '')
        setNotice('Voice proposal loaded as an unsaved editable draft. Review products, quantities, units, and customer, then explicitly save the draft.')
        onVoiceProposalLoaded(null)
      } catch (reason) {
        if (!cancelled) setError(reason.message || 'Could not load the voice proposal.')
      } finally { if (!cancelled) setLoading(false) }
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
      if (!editing) idempotencyKey.current ||= crypto.randomUUID()
      const response = await fetch(editing ? `/api/invoices/drafts/${draft.id}` : '/api/invoices/drafts', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', ...(editing ? {} : { 'Idempotency-Key': idempotencyKey.current }) },
        body: JSON.stringify({
          customerName: customerId ? null : customerName.trim() || null,
          ...(customerId ? { customerId } : {}),
          ...(editing ? { expectedVersion: draft.version } : {}),
          items: lines.map(line => ({ productId: line.productId, unitId: Number(line.unitId), quantity: line.quantity })),
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not save draft.')
      setDraft(result)
      setLines(result.items.map(line => {
        const product = products.find(candidate => String(candidate.id) === String(line.productId))
        return { ...line, baseUnitId: product?.baseUnitId || line.unitId, baseUnitCode: product?.baseUnitCode || line.unitCode, baseUnitLabel: product?.baseUnitLabel || line.unitLabel, conversions: product?.conversions || [] }
      }))
      setCustomerName(result.customerName || '')
      setCustomerId(result.customerId ?? null)
      setNotice(editing ? 'Draft changes saved to the server.' : 'Draft saved to the server. It is not a confirmed invoice.')
      refreshDrafts()
    } catch (reason) { setError(reason.message || 'Could not save draft.') }
    finally { setLoading(false) }
  }
  const cancelDraft = async () => {
    if (!draft) return
    setLoading(true); setError('')
    try {
      const response = await fetch(`/api/invoices/drafts/${draft.id}/cancel`, { method: 'POST' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not cancel draft.')
      setDraft(result); setNotice('Draft cancelled. No invoice or stock changes were made.')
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
      setDraft(result)
      setCustomerName(result.customerName || '')
      setCustomerId(result.customerId ?? null)
      setLines(result.items.map(line => {
        const product = products.find(candidate => String(candidate.id) === String(line.productId))
        return { ...line, baseUnitId: product?.baseUnitId || line.unitId, baseUnitCode: product?.baseUnitCode || line.unitCode, baseUnitLabel: product?.baseUnitLabel || line.unitLabel, conversions: product?.conversions || [] }
      }))
      setNotice('Open server draft loaded for review.')
    } catch (reason) { setError(reason.message || 'Could not load draft.') }
    finally { setLoading(false) }
  }

  return <div className="catalog-page pos-page">
    <div className="greeting-row"><div><div className="eyebrow"><span className="eyebrow-dot"/> SERVER-SAVED BILL DRAFT</div><h1>POS Billing</h1><p className="subhead">Build a reviewable draft. Saving it does not issue an invoice.</p></div><div className="catalog-header-actions">{draft&&<button className="button button-outline" onClick={()=>{setDraft(null);setLines([]);setCustomerName('');setCustomerId(null);setNotice('');setError('');idempotencyKey.current=null}}>Start another draft</button>}<div className="pos-draft-status">{draft ? `Draft · ${draft.status} · v${draft.version}` : 'Unsaved draft'}</div></div></div>
    {notice && <div className="catalog-notice"><Check size={16}/>{notice}</div>}{error && <div className="catalog-error"><AlertCircle size={16}/>{error}</div>}
    <div className="pos-layout">
      <section className="invoice-card pos-products"><div className="table-heading"><div><h2>Products</h2><p>Choose a catalog item to add it to this draft.</p></div><label className="search-box"><Search size={16}/><input aria-label="Search products" placeholder="Search by name, SKU, barcode" value={search} onChange={event => setSearch(event.target.value)}/></label></div>
        <div className="pos-product-list">{products.map(product => <button className="pos-product" key={product.id} onClick={() => addProduct(product)}><span className="product-thumb"><Package size={16}/></span><span><b>{product.name}</b><small>{product.sku || product.barcode || 'Catalog product'} · {inr(product.sellingPrice)} / {product.baseUnitCode}</small></span><CirclePlus size={17}/></button>)}{!products.length && <div className="empty-state">No matching active products.</div>}</div>
      </section>
      <section className="invoice-card pos-cart"><div className="table-heading"><div><h2>Bill draft <span className="total-pill">{lines.length}</span></h2><p>Review product, unit, and quantity.</p></div></div>
        {savedDrafts.length > 0 && !draft && <div className="pos-resume"><b>Resume an open draft</b>{savedDrafts.map(saved => <button key={saved.id} onClick={() => resumeDraft(saved.id)} disabled={loading}><span>{saved.customerName || 'Walk-in'} · {saved.items.length} items</span><small>{inr(saved.subtotal)} subtotal</small></button>)}</div>}
        <label className="pos-customer">CUSTOMER NAME (OPTIONAL)<input value={customerName} onChange={event => { setCustomerName(event.target.value); setCustomerId(null) }} placeholder="Leave blank for walk-in" disabled={draft?.status !== 'open' && Boolean(draft)}/>{customerId && <small>Matched existing customer; editing this name uses a walk-in snapshot instead.</small>}</label>
        <div className="pos-lines">{lines.map((line, index) => {
          const conversions = line.conversions || []
          const units = [{ id: line.baseUnitId || line.unitId, code: line.baseUnitCode || line.unitCode, label: line.baseUnitLabel || line.unitLabel }, ...conversions]
          return <article className="pos-line" key={`${line.productId}-${index}`}><div className="pos-line-heading"><b>{line.productName}</b>{(!draft || draft.status === 'open') && <button aria-label={`Remove ${line.productName}`} onClick={() => setLines(current => current.filter((_, lineIndex) => lineIndex !== index))}><Trash2 size={15}/></button>}</div><div className="pos-line-controls"><label>Qty<input type="number" min="0.001" step="0.001" value={line.quantity} onChange={event => updateLine(index, 'quantity', event.target.value)} disabled={draft?.status !== 'open' && Boolean(draft)}/></label><label>Unit<select value={line.unitId} onChange={event => updateLine(index, 'unitId', event.target.value)} disabled={draft?.status !== 'open' && Boolean(draft)}>{units.map(unit => <option key={unit.id} value={unit.id}>{unit.label} ({unit.code})</option>)}</select></label><span>{line.lineTotal != null ? inr(line.lineTotal) : '—'}</span></div></article>
        })}{!lines.length && <div className="empty-state">Add products to start a bill.</div>}</div>
        <div className="pos-total"><span>Subtotal {draft ? '(server preview)' : '(available after saving draft)'}</span><b>{draft ? inr(draft.subtotal) : '—'}</b></div>
        <div className="pos-warning"><AlertCircle size={16}/><span>Tax is not calculated in this preview. Verified GST rules and sale-linked inventory validation are not implemented.</span></div>
        {draft && <ul className="pos-blockers">{draft.confirmationBlockers.map(blocker => <li key={blocker}>{blocker.replaceAll('-', ' ')}</li>)}</ul>}
        <div className="pos-actions"><button className="button button-outline" onClick={cancelDraft} disabled={!draft || draft.status !== 'open' || loading}>Cancel draft</button><button className="button button-dark" onClick={saveDraft} disabled={loading || (Boolean(draft) && draft.status !== 'open')}>{loading ? 'Saving…' : draft ? 'Save changes' : 'Save draft'}</button></div>
        <button className="button pos-confirm" disabled title="Confirmation is unavailable until verified GST calculation and sale-linked inventory validation are implemented">Confirm bill — unavailable</button>
      </section>
    </div>
  </div>
}
