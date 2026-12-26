export const invalid = message => Object.assign(new Error(message), { status: 400 })
export const moneyCents = value => {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(value))
  if (!match) throw invalid('Product price is outside the supported money range.')
  return BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || 0)
}
export const quantityMilli = value => {
  const match = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(String(value))
  if (!match) throw invalid('Quantity must be positive with up to 3 decimal places.')
  const milli = BigInt(match[1]) * 1000n + BigInt((match[2] || '').padEnd(3, '0') || 0)
  if (!milli || milli > 1000000000000n) throw invalid('Quantity must be positive and within the supported range.')
  return { milli, value: `${BigInt(match[1])}.${(match[2] || '').padEnd(3, '0')}` }
}
const factorMicros = value => {
  const match = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(String(value))
  if (!match) throw invalid('Product unit conversion is invalid.')
  return BigInt(match[1]) * 1000000n + BigInt((match[2] || '').padEnd(6, '0') || 0)
}
export const fixedMoney = cents => `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`
export function calculateLineTotal({ baseUnitPrice, quantity, conversionToBase }) {
  const quantityValue = quantityMilli(quantity).milli
  const factor = factorMicros(conversionToBase)
  const rawCents = moneyCents(baseUnitPrice) * quantityValue * factor
  const cents = (rawCents + 500000000n) / 1000000000n
  if (cents > 999999999999n) throw invalid('Line total exceeds the supported amount. Reduce the quantity.')
  return fixedMoney(cents)
}
const normalizedText = (value, field, max, required = false) => {
  if (value == null || value === '') {
    if (required) throw invalid(`${field} is required.`)
    return null
  }
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw invalid(`${field} must be text of at most ${max} characters.`)
  return value.trim() || null
}
const positiveId = (value, field, optional = false) => {
  if ((value == null || value === '') && optional) return null
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id <= 0) throw invalid(`${field} must be a valid id.`)
  return id
}

export function validateDraftInput(body = {}) {
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) throw invalid('A draft must contain 1 to 100 product lines.')
  const customerId = positiveId(body.customerId, 'Customer', true)
  const customerName = normalizedText(body.customerName, 'Customer name', 180)
  if (customerId && customerName) throw invalid('Choose either an existing customer or a customer name, not both.')
  const items = body.items.map((item, index) => {
    if (!item || typeof item.quantity !== 'string' && typeof item.quantity !== 'number') throw invalid(`Line ${index + 1} quantity is invalid.`)
    const quantity = quantityMilli(item.quantity)
    return { productId: positiveId(item.productId, `Line ${index + 1} product`), unitId: positiveId(item.unitId, `Line ${index + 1} unit`), quantity: quantity.value }
  })
  return { customerId, customerName, items }
}

export async function resolveLines(connection, input, lock = false) {
  const lines = []
  for (const [index, item] of input.items.entries()) {
    const [[product]] = await connection.execute(
      `SELECT p.id, p.name, p.sku, p.selling_price AS baseUnitPrice, p.hsn_code AS hsnCode,
              p.gst_rate AS gstRate, p.tax_inclusive AS taxInclusive,
              u.id AS baseUnitId, u.code AS baseUnitCode, u.label AS baseUnitLabel
       FROM products p JOIN units u ON u.id = p.base_unit_id
       WHERE p.id = ? AND p.is_active = 1 AND u.is_active = 1${lock ? ' LOCK IN SHARE MODE' : ''}`, [item.productId],
    )
    if (!product) throw invalid(`Product on line ${index + 1} is unavailable. Refresh the catalog and try again.`)
    let unit = { id: product.baseUnitId, code: product.baseUnitCode, label: product.baseUnitLabel, factor: '1.000000' }
    if (item.unitId !== Number(product.baseUnitId)) {
      const [conversions] = await connection.execute(
        `SELECT c.conversion_to_base AS factor, u.id, u.code, u.label
         FROM product_unit_conversions c JOIN units u ON u.id = c.unit_id
         WHERE c.product_id = ? AND c.unit_id = ? AND u.is_active = 1${lock ? ' LOCK IN SHARE MODE' : ''}`, [item.productId, item.unitId],
      )
      if (!conversions.length) throw invalid(`Unit on line ${index + 1} is not configured for ${product.name}.`)
      unit = conversions[0]
    }
    lines.push({
      lineNumber: index + 1, productId: product.id, productName: product.name, sku: product.sku,
      baseUnitId: product.baseUnitId, baseUnitCode: product.baseUnitCode,
      quantity: item.quantity, unitId: unit.id, unitCode: unit.code, unitLabel: unit.label,
      conversionToBase: unit.factor, baseUnitPrice: product.baseUnitPrice,
      hsnCode: product.hsnCode, gstRate: product.gstRate, taxInclusive: Boolean(Number(product.taxInclusive)),
      lineTotal: calculateLineTotal({ baseUnitPrice: product.baseUnitPrice, quantity: item.quantity, conversionToBase: unit.factor }),
    })
  }
  return lines
}

export async function resolveCustomer(connection, input, lock = false) {
  if (!input.customerId) return { id: null, name: input.customerName }
  const [rows] = await connection.execute(`SELECT id, name FROM clients WHERE id = ? AND is_active = 1${lock ? ' LOCK IN SHARE MODE' : ''}`, [input.customerId])
  if (!rows.length) throw invalid('Customer was not found or is inactive. Refresh and choose an active customer or walk-in.')
  return rows[0]
}

export async function readDraftItems(pool, publicId) {
  const [items] = await pool.execute(
    `SELECT line_number AS lineNumber, product_id AS productId, product_name_snapshot AS productName,
            quantity, unit_id AS unitId, unit_code_snapshot AS unitCode, unit_label_snapshot AS unitLabel,
            conversion_to_base_snapshot AS conversionToBase, base_unit_price_snapshot AS baseUnitPrice,
            hsn_code_snapshot AS hsnCode, gst_rate_snapshot AS gstRate, tax_inclusive_snapshot AS taxInclusive,
            line_total AS lineTotal
     FROM invoice_draft_items WHERE draft_public_id = ? ORDER BY line_number`, [publicId],
  )
  return items.map(item => ({ ...item, taxInclusive: Boolean(Number(item.taxInclusive)) }))
}
