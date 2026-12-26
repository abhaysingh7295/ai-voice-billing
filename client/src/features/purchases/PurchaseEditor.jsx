export const newLine = () => ({ productId: '', unitId: '', rate: '', quantity: '1', discount: '0', batch: '' })

export function PurchaseEditor({ input, products, suppliers, update }) {
  function modify(index, changes) {
    update({ items: input.items.map((line, i) => i === index ? { ...line, ...changes } : line) })
  }
  return <>
    <label>Supplier<select required value={input.supplierId} onChange={e => update({ supplierId: e.target.value })}>
      <option value="">Choose demo supplier</option>
      {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <div className="purchase-fields">
      <label>Invoice number<input required maxLength={64} value={input.invoiceNumber} onChange={e => update({ invoiceNumber: e.target.value })} /></label>
      <label>Invoice date<input type="date" required value={input.invoiceDate} onChange={e => update({ invoiceDate: e.target.value })} /></label>
    </div>
    <label>Demo tax scenario<select value={input.supplyStateCode} onChange={e => update({ supplyStateCode: e.target.value })}>
      <option value="27">Within Maharashtra · CGST + SGST</option>
      <option value="29">Interstate · IGST</option>
    </select></label>
    {input.items.map((line, index) => {
      const product = products.find(p => String(p.id) === line.productId)
      const units = product ? [{ unitId: product.baseUnitId, unitCode: product.baseUnitCode, conversionToBase: 1 }, ...product.conversions] : []
      return <div key={index} className="purchase-line">
        <label>Product {index + 1}<select required value={line.productId} onChange={e => {
          const item = products.find(p => String(p.id) === e.target.value)
          modify(index, { ...newLine(), productId: e.target.value, unitId: item?.baseUnitId ?? '', rate: item?.purchaseCost ?? '' })
        }}>
          <option value="">Choose demo product</option>
          {products.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}
        </select></label>
        <div className="purchase-fields">
          <label>Quantity<input type="number" min="0.001" step="0.001" required value={line.quantity} onChange={e => modify(index, { quantity: e.target.value })} /></label>
          <label>Unit<select required value={line.unitId} onChange={e => {
            const unit = units.find(u => String(u.unitId) === e.target.value)
            modify(index, { unitId: e.target.value, rate: product.purchaseCost ? (Number(product.purchaseCost) * Number(unit.conversionToBase)).toFixed(2) : '' })
          }}>
            {units.map(u => <option value={u.unitId} key={u.unitId}>
              {u.unitCode}{String(u.unitId) !== String(product.baseUnitId) && ` = ${Number(u.conversionToBase)} ${product.baseUnitCode}`}
            </option>)}
          </select></label>
          <label>Rate per unit before GST<input type="number" min="0.01" step="0.01" required value={line.rate} onChange={e => modify(index, { rate: e.target.value })} /></label>
          <label>Line discount ₹<input type="number" min="0" step="0.01" required value={line.discount} onChange={e => modify(index, { discount: e.target.value })} /></label>
          <label>Batch reference<input maxLength={64} value={line.batch} onChange={e => modify(index, { batch: e.target.value })} /></label>
          {input.items.length > 1 && <button type="button" className="button button-outline" onClick={() => update({ items: input.items.filter((_, i) => i !== index) })}>Remove line</button>}
        </div>
      </div>
    })}
    <button type="button" className="button button-outline" disabled={input.items.length >= 100} onClick={() => update({ items: [...input.items, newLine()] })}>Add product</button>
    <div className="purchase-fields">
      <label>Extra charges ₹<input type="number" min="0" step="0.01" required value={input.fees} onChange={e => update({ fees: e.target.value })} /></label>
      <label>Amount paid ₹<input type="number" min="0" step="0.01" required value={input.paid} onChange={e => update({ paid: e.target.value })} /></label>
    </div>
  </>
}

export function ReturnEditor({ record, input, update }) {
  return <>
    <h3>{record.invoiceNumber} · {record.supplier}</h3>
    <label>Action<select value={input.kind} onChange={e => update({ kind: e.target.value })}>
      <option value="return">Return goods</option>
      {!record.revision && <option value="cancel">Cancel whole purchase</option>}
    </select></label>
    {input.kind === 'return' ? <>
      <p>Enter quantities to send back. Extra charges remain on the invoice.</p>
      {record.items.filter(item => Number(item.remaining)).map(item =>
        <label key={item.lineNumber}>{item.lineNumber}. {item.productName} · {item.remaining} {item.unitCode} available to return
          <input type="number" min="0" max={item.remaining} step="0.001" placeholder="0"
            value={input.quantities[item.lineNumber] || ''} onChange={e => update({ quantities: { ...input.quantities, [item.lineNumber]: e.target.value } })} />
        </label>)}
    </> : <p>Cancellation removes all received stock and reverses the full invoice including charges.</p>}
    <label>Reason<input required maxLength={240} value={input.reason} onChange={e => update({ reason: e.target.value })} /></label>
  </>
}
