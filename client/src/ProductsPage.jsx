import { useEffect, useState } from 'react'
import { Check, Package, Plus, Search, X } from 'lucide-react'

const blankProduct = { name: '', sku: '', barcode: '', categoryId: '', brand: '', description: '', hsnCode: '', gstRate: '', taxInclusive: false, purchaseCost: '', sellingPrice: '', mrp: '', baseUnitId: '', reorderLevel: '0', conversions: [] }
const inr = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0))

export default function ProductsPage() {
  const [products, setProducts] = useState([])
  const [units, setUnits] = useState([])
  const [categories, setCategories] = useState([])
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [reload, setReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(blankProduct)
  const [showCategoryForm, setShowCategoryForm] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [categoryBusy, setCategoryBusy] = useState(false)

  useEffect(() => {
    Promise.all(['/api/units', '/api/categories'].map(url => fetch(url).then(async response => {
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not load catalog setup.')
      return data
    }))).then(([unitRows, categoryRows]) => {
      setUnits(unitRows)
      setCategories(categoryRows)
    }).catch(reason => setError(reason.message)).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    fetch(`/api/products?search=${encodeURIComponent(search)}${categoryFilter ? `&categoryId=${categoryFilter}` : ''}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not load products.')
        return data
      })
      .then(setProducts)
      .catch(reason => { if (reason.name !== 'AbortError') setError(reason.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [search, categoryFilter, reload])

  const setField = (key, value) => setForm(previous => ({ ...previous, [key]: value }))
  const startCreate = () => { setEditingId(null); setForm({ ...blankProduct, baseUnitId: units[0]?.id?.toString() || '' }); setError(''); setNotice(''); setShowModal(true) }
  const startEdit = product => {
    setEditingId(product.id)
    setForm({
      name: product.name || '', sku: product.sku || '', barcode: product.barcode || '', categoryId: product.categoryId?.toString() || '',
      brand: product.brand || '', description: product.description || '', hsnCode: product.hsnCode || '', gstRate: product.gstRate ?? '',
      taxInclusive: product.taxInclusive, purchaseCost: product.purchaseCost ?? '', sellingPrice: product.sellingPrice ?? '',
      mrp: product.mrp ?? '', baseUnitId: product.baseUnitId?.toString() || '', reorderLevel: product.reorderLevel ?? '0',
      conversions: product.conversions.map(unit => ({ unitId: unit.unitId.toString(), conversionToBase: unit.conversionToBase })),
    })
    setError(''); setNotice(''); setShowModal(true)
  }
  const saveProduct = async event => {
    event.preventDefault(); setError('')
    try {
      const response = await fetch(editingId ? `/api/products/${editingId}` : '/api/products', {
        method: editingId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not save product.')
      setShowModal(false); setNotice(editingId ? 'Product updated.' : 'Product added to the catalog.'); setReload(value => value + 1)
    } catch (reason) { setError(reason.message) }
  }
  const toggleProduct = async product => {
    setError('')
    try {
      const response = await fetch(`/api/products/${product.id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: !product.isActive }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not update product status.')
      setNotice(result.isActive ? 'Product activated.' : 'Product deactivated. It remains in historical records.')
      setReload(value => value + 1)
    } catch (reason) { setError(reason.message) }
  }
  const addConversion = () => setField('conversions', [...form.conversions, { unitId: '', conversionToBase: '' }])
  const updateConversion = (index, key, value) => setField('conversions', form.conversions.map((unit, i) => i === index ? { ...unit, [key]: value } : unit))
  const removeConversion = index => setField('conversions', form.conversions.filter((_, i) => i !== index))
  const addCategory = async event => {
    event.preventDefault(); setCategoryBusy(true); setError('')
    try {
      const response = await fetch('/api/categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: categoryName }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not add category.')
      setCategories(previous => [...previous, result].sort((a, b) => a.name.localeCompare(b.name)))
      setField('categoryId', result.id.toString())
      setCategoryName(''); setShowCategoryForm(false); setNotice('Category added.')
    } catch (reason) { setError(reason.message) } finally { setCategoryBusy(false) }
  }

  return <div className="catalog-page">
    <div className="greeting-row"><div><div className="eyebrow"><span className="eyebrow-dot"/> CATALOG MANAGEMENT</div><h1>Products</h1><p className="subhead">Keep names, prices and pack sizes ready for the counter.</p></div><div className="catalog-header-actions"><button className="button button-outline" onClick={() => { setShowCategoryForm(value => !value); setError('') }}>＋ Category</button><button className="button button-dark" onClick={startCreate} disabled={!units.length}><Plus size={16}/> Add product</button></div></div>
    {notice&&<div className="catalog-notice"><Check size={15}/>{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notification"><X size={13}/></button></div>}
    {error&&<div className="catalog-error" role="alert">{error}<button className="button button-outline" onClick={() => { setError(''); setReload(value => value + 1) }}>Retry</button></div>}
    {showCategoryForm&&<form className="category-create" onSubmit={addCategory}><div><b>New category</b><span>Create a category for organizing products.</span></div><input required maxLength="120" value={categoryName} onChange={event => setCategoryName(event.target.value)} placeholder="e.g. Grains & pulses" aria-label="New category name"/><button className="button button-dark" disabled={categoryBusy}>{categoryBusy?'Saving…':'Save category'}</button></form>}
    <section className="invoice-card catalog-card"><div className="table-heading"><div><h2>Product catalog <span className="total-pill">{products.length}</span></h2><p>Search by product, SKU or barcode. Prices are in Indian rupees.</p></div><div className="table-actions"><label className="search-box"><Search size={16}/><input aria-label="Search products" placeholder="Search products…" value={search} onChange={event => setSearch(event.target.value)}/></label><select className="catalog-select" aria-label="Filter by category" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="">All categories</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></div></div>
      <div className="table-wrap"><table className="products-table"><thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>SELLING PRICE</th><th>BASE UNIT / PACKS</th><th>GST</th><th>STATUS</th><th/></tr></thead><tbody>{products.map(product=><tr key={product.id}><td><div className="product-name-cell"><span className="product-thumb"><Package size={16}/></span><span><b>{product.name}</b><small>{product.sku||product.barcode||'No SKU / barcode'}</small></span></div></td><td>{product.categoryName||<span className="muted-text">Uncategorized</span>}</td><td className="amount-cell">{inr(product.sellingPrice)}</td><td><b>{product.baseUnitCode}</b>{product.conversions.length>0&&<small className="row-caption">{product.conversions.map(unit=>`1 ${unit.unitCode} = ${unit.conversionToBase} ${product.baseUnitCode}`).join(' · ')}</small>}</td><td>{product.gstRate==null?<span className="muted-text">Not set</span>:`${product.gstRate}%`}</td><td><span className={`status ${product.isActive?'status-paid':'status-inactive'}`}><i/>{product.isActive?'Active':'Inactive'}</span></td><td><div className="catalog-row-actions"><button className="row-more" onClick={() => startEdit(product)} aria-label={`Edit ${product.name}`}>Edit</button><button className="row-more" onClick={() => toggleProduct(product)} aria-label={`${product.isActive?'Deactivate':'Activate'} ${product.name}`}>{product.isActive?'Deactivate':'Activate'}</button></div></td></tr>)}</tbody></table>{loading?<div className="empty-state">Loading catalog…</div>:products.length===0&&!error?<div className="empty-state">No products yet. Add a product to begin building your catalog.</div>:null}</div>
    </section>
    {showModal&&<div className="modal-backdrop" onMouseDown={event => event.target===event.currentTarget&&setShowModal(false)}><section className="invoice-modal product-modal"><header><div><span className="modal-icon"><Package size={18}/></span><div><h2>{editingId?'Edit product':'Add a product'}</h2><p>GST and HSN fields are optional until verified for your shop.</p></div></div><button className="icon-button" onClick={() => setShowModal(false)} aria-label="Close"><X size={18}/></button></header>{error&&<div className="catalog-error" role="alert">{error}</div>}<form onSubmit={saveProduct}>
      <label>PRODUCT NAME<input required maxLength="180" autoFocus value={form.name} onChange={event => setField('name',event.target.value)} placeholder="e.g. Basmati rice"/></label>
      <div className="form-split"><label>SKU<input maxLength="64" value={form.sku} onChange={event => setField('sku',event.target.value)} placeholder="Optional internal code"/></label><label>BARCODE<input maxLength="128" value={form.barcode} onChange={event => setField('barcode',event.target.value)} placeholder="Scan or enter barcode"/></label></div>
      <div className="form-split"><label>CATEGORY<select value={form.categoryId} onChange={event => setField('categoryId',event.target.value)}><option value="">Uncategorized</option>{categories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>BRAND<input maxLength="120" value={form.brand} onChange={event => setField('brand',event.target.value)} placeholder="Optional"/></label></div>
      <div className="form-split"><label>BASE STOCK UNIT<select required value={form.baseUnitId} onChange={event => setField('baseUnitId',event.target.value)}><option value="">Choose a unit</option>{units.map(unit=><option key={unit.id} value={unit.id}>{unit.label} ({unit.code})</option>)}</select></label><label>REORDER LEVEL<input type="number" min="0" step="0.001" value={form.reorderLevel} onChange={event => setField('reorderLevel',event.target.value)}/></label></div>
      <div className="form-split"><label>PURCHASE COST (INR)<input type="number" min="0" step="0.01" value={form.purchaseCost} onChange={event => setField('purchaseCost',event.target.value)} placeholder="Optional"/></label><label>SELLING PRICE (INR)<input required type="number" min="0" step="0.01" value={form.sellingPrice} onChange={event => setField('sellingPrice',event.target.value)} placeholder="0.00"/></label></div>
      <div className="form-split"><label>MRP (INR)<input type="number" min="0" step="0.01" value={form.mrp} onChange={event => setField('mrp',event.target.value)} placeholder="Optional"/></label><label>HSN CODE<input maxLength="20" value={form.hsnCode} onChange={event => setField('hsnCode',event.target.value)} placeholder="Optional, verify with your CA"/></label></div>
      <div className="form-split"><label>GST RATE (%)<input type="number" min="0" max="100" step="0.01" value={form.gstRate} onChange={event => setField('gstRate',event.target.value)} placeholder="Leave blank until verified"/></label><label className="tax-inclusive-toggle"><span>PRICE INCLUDES TAX</span><input type="checkbox" checked={form.taxInclusive} onChange={event => setField('taxInclusive',event.target.checked)}/></label></div>
      <label>DESCRIPTION<input maxLength="500" value={form.description} onChange={event => setField('description',event.target.value)} placeholder="Optional product notes"/></label>
      <div className="conversion-editor"><div className="conversion-heading"><span>PRODUCT-SPECIFIC PACK SIZES</span><button type="button" className="row-more" onClick={addConversion}>+ Add unit conversion</button></div><p>Set each package size for this product only; no global pack-size assumptions are made.</p>{form.conversions.map((conversion,index)=><div className="conversion-row" key={index}><select required aria-label={`Alternate unit ${index+1}`} value={conversion.unitId} onChange={event => updateConversion(index,'unitId',event.target.value)}><option value="">Alternate unit</option>{units.filter(unit=>unit.id.toString()!==form.baseUnitId).map(unit=><option key={unit.id} value={unit.id}>{unit.label} ({unit.code})</option>)}</select><span>equals</span><input required type="number" min="0.000001" step="0.000001" aria-label={`Base unit quantity for conversion ${index+1}`} value={conversion.conversionToBase} onChange={event => updateConversion(index,'conversionToBase',event.target.value)}/><b>{units.find(unit=>unit.id.toString()===form.baseUnitId)?.code||'base units'}</b><button type="button" className="row-more conversion-remove" onClick={()=>removeConversion(index)} aria-label="Remove conversion">×</button></div>)}</div>
      <footer><button type="button" className="button button-outline" onClick={() => setShowModal(false)}>Cancel</button><button type="submit" className="button button-dark">{editingId?'Save product':'Add product'}</button></footer>
    </form></section></div>}
  </div>
}
