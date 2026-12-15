import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, ClipboardList, Save, Settings2 } from 'lucide-react'

const blank = { shopName: '', addressLine1: '', addressLine2: '', city: '', state: '', stateCode: '', pincode: '', gstin: '', gstRegistrationType: '' }
const quantityLabel = value => `${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 6 })}`

export default function ShopSettingsPage() {
  const [settings, setSettings] = useState(blank)
  const [configured, setConfigured] = useState(false)
  const [products, setProducts] = useState([])
  const [stock, setStock] = useState([])
  const [selectedProductId, setSelectedProductId] = useState('')
  const [movementType, setMovementType] = useState('opening')
  const [direction, setDirection] = useState('in')
  const [quantity, setQuantity] = useState('')
  const [unitId, setUnitId] = useState('')
  const [reason, setReason] = useState('')
  const movementKey = useRef(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const selectedProduct = useMemo(() => products.find(product => String(product.id) === String(selectedProductId)), [products, selectedProductId])
  const units = useMemo(() => selectedProduct ? [
    { id: selectedProduct.baseUnitId, code: selectedProduct.baseUnitCode, label: selectedProduct.baseUnitLabel },
    ...(selectedProduct.conversions || []),
  ] : [], [selectedProduct])

  const refreshInventory = async () => {
    const [productResponse, inventoryResponse] = await Promise.all([fetch('/api/products'), fetch('/api/inventory')])
    const [productRows, inventoryRows] = await Promise.all([productResponse.json(), inventoryResponse.json()])
    if (!productResponse.ok) throw new Error(productRows.error || 'Could not load products.')
    if (!inventoryResponse.ok) throw new Error(inventoryRows.error || 'Could not load stock ledger.')
    setProducts(productRows)
    setStock(inventoryRows)
    setSelectedProductId(current => current || productRows[0]?.id?.toString() || '')
  }

  useEffect(() => {
    Promise.all([fetch('/api/settings/shop'), refreshInventory()]).then(async ([settingsResponse]) => {
      const data = await settingsResponse.json()
      if (!settingsResponse.ok) throw new Error(data.error || 'Could not load shop settings.')
      setSettings(Object.fromEntries(Object.keys(blank).map(key => [key, data[key] || ''])))
      setConfigured(data.configured)
    }).catch(reason => setError(reason.message)).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!selectedProduct) { setUnitId(''); return }
    setUnitId(selectedProduct.baseUnitId.toString())
  }, [selectedProduct])

  const updateSettings = (key, value) => setSettings(current => ({ ...current, [key]: value }))
  const saveSettings = async event => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/settings/shop', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not save shop settings.')
      setSettings(Object.fromEntries(Object.keys(blank).map(key => [key, data[key] || ''])))
      setConfigured(data.configured)
      setNotice(data.configured ? 'Shop profile saved. Tax calculation still requires the verified business/tax rules.' : 'Partial shop settings saved. Add all required verified fields to complete the profile.')
    } catch (reason) { setError(reason.message || 'Could not save shop settings.') }
    finally { setSaving(false) }
  }

  const recordMovement = async event => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('')
    try {
      const payload = { productId: selectedProductId, unitId, quantity, reason, ...(movementType === 'adjustment' ? { direction } : {}) }
      const fingerprint = JSON.stringify(payload)
      if (!movementKey.current || movementKey.current.fingerprint !== fingerprint) movementKey.current = { fingerprint, key: crypto.randomUUID() }
      const response = await fetch(movementType === 'opening' ? '/api/inventory/opening' : '/api/inventory/adjustments', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': movementKey.current.key },
        body: JSON.stringify(payload),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not record stock movement.')
      setNotice(`${movementType === 'opening' ? 'Opening balance' : `Stock adjustment ${direction}`} recorded for ${selectedProduct?.name}. Ledger entries are append-only.`)
      movementKey.current = null
      setQuantity(''); setReason('')
      await refreshInventory()
    } catch (reason) { setError(reason.message || 'Could not record stock movement.') }
    finally { setSaving(false) }
  }

  const selectedStock = stock.find(row => String(row.productId) === String(selectedProductId))

  return <div className="catalog-page settings-page">
    <div className="greeting-row"><div><div className="eyebrow"><span className="eyebrow-dot"/> SINGLE-SHOP CONFIGURATION</div><h1>Shop Settings</h1><p className="subhead">Enter verified business details and record stock as append-only movements.</p></div><span className={`settings-status ${configured ? 'settings-ready' : ''}`}>{configured ? 'Profile complete' : 'Needs verified details'}</span></div>
    {notice && <div className="catalog-notice"><Check size={16}/>{notice}</div>}{error && <div className="catalog-error"><AlertCircle size={16}/>{error}</div>}
    <div className="settings-grid">
      <section className="invoice-card settings-card"><div className="table-heading"><div><h2><Settings2 size={17}/> Shop profile & GST registration</h2><p>Save only details verified by the shop owner/CA. Values are blank until supplied.</p></div></div>
        <form className="settings-form" onSubmit={saveSettings}>
          <div className="settings-fields">
            <label>SHOP / LEGAL NAME<input maxLength="180" value={settings.shopName} onChange={event => updateSettings('shopName', event.target.value)} placeholder="Verified shop name"/></label>
            <label>GSTIN<input maxLength="15" value={settings.gstin} onChange={event => updateSettings('gstin', event.target.value.toUpperCase())} placeholder="15-character verified GSTIN" autoCapitalize="characters"/></label>
            <label>ADDRESS LINE 1<input maxLength="180" value={settings.addressLine1} onChange={event => updateSettings('addressLine1', event.target.value)} placeholder="Shop address"/></label>
            <label>ADDRESS LINE 2<input maxLength="180" value={settings.addressLine2} onChange={event => updateSettings('addressLine2', event.target.value)} placeholder="Optional"/></label>
            <label>CITY<input maxLength="120" value={settings.city} onChange={event => updateSettings('city', event.target.value)}/></label>
            <label>STATE<input maxLength="120" value={settings.state} onChange={event => updateSettings('state', event.target.value)}/></label>
            <label>STATE CODE<input maxLength="2" inputMode="numeric" value={settings.stateCode} onChange={event => updateSettings('stateCode', event.target.value)}/></label>
            <label>PIN CODE<input maxLength="12" inputMode="numeric" value={settings.pincode} onChange={event => updateSettings('pincode', event.target.value)}/></label>
            <label>GST REGISTRATION TYPE<select value={settings.gstRegistrationType} onChange={event => updateSettings('gstRegistrationType', event.target.value)}><option value="">Select verified type</option><option value="regular">Regular</option><option value="composition">Composition</option></select></label>
          </div>
          <div className="settings-note"><AlertCircle size={15}/>Saving this profile does not define product tax rates or calculate GST. Invoice confirmation remains disabled until tax policy and inventory validation are implemented.</div>
          <button className="button button-dark" type="submit" disabled={saving || loading}><Save size={15}/>{saving ? 'Saving…' : 'Save verified details'}</button>
        </form>
      </section>
      <section className="invoice-card settings-card"><div className="table-heading"><div><h2><ClipboardList size={17}/> Inventory ledger</h2><p>Set one opening balance, then use reasoned compensating adjustments. Existing entries are never edited.</p></div></div>
        <div className="settings-stock-list">{stock.map(item => <div className="settings-stock-row" key={item.productId}><span><b>{item.productName}</b><small>{item.openingRecorded ? 'Opening recorded' : item.hasMovements ? 'Movement history exists' : 'Opening not recorded'} · reorder at {item.reorderLevel} {item.baseUnitCode}</small></span><strong>{quantityLabel(item.onHandBase)} {item.baseUnitCode}</strong></div>)}{!loading && stock.length === 0 && <div className="empty-state">Add verified products in Products before recording opening stock.</div>}</div>
        <form className="settings-form movement-form" onSubmit={recordMovement}>
          <label>PRODUCT<select value={selectedProductId} onChange={event => setSelectedProductId(event.target.value)} disabled={!products.length}><option value="">Select product</option>{products.map(product => <option value={product.id} key={product.id}>{product.name}</option>)}</select></label>
          <div className="settings-fields movement-fields">
            <label>MOVEMENT<select value={movementType} onChange={event => setMovementType(event.target.value)}><option value="opening">Opening balance</option><option value="adjustment">Stock correction</option></select></label>
            {movementType === 'adjustment' && <label>DIRECTION<select value={direction} onChange={event => setDirection(event.target.value)}><option value="in">Increase stock</option><option value="out">Decrease stock</option></select></label>}
            <label>QUANTITY<input type="number" min="0.001" step="0.001" value={quantity} onChange={event => setQuantity(event.target.value)} placeholder="Enter counted quantity"/></label>
            <label>UNIT<select value={unitId} onChange={event => setUnitId(event.target.value)} disabled={!units.length}>{units.map(unit => <option key={unit.id} value={unit.id}>{unit.label} ({unit.code})</option>)}</select></label>
            <label className="settings-full">REASON / COUNT REFERENCE<input maxLength="240" value={reason} onChange={event => setReason(event.target.value)} placeholder="e.g. Physical opening count, date, and reference"/></label>
          </div>
          {selectedStock && <p className="settings-current-stock">Current on-hand: <b>{quantityLabel(selectedStock.onHandBase)} {selectedStock.baseUnitCode}</b>{movementType === 'opening' && selectedStock.openingRecorded ? ' · An opening record already exists; use a correction instead.' : ''}</p>}
          <button className="button button-dark" type="submit" disabled={saving || loading || !selectedProduct || !quantity || !reason || (movementType === 'opening' && selectedStock?.hasMovements)}><Check size={15}/>{saving ? 'Recording…' : movementType === 'opening' ? 'Record opening balance' : 'Append stock adjustment'}</button>
        </form>
      </section>
    </div>
  </div>
}
