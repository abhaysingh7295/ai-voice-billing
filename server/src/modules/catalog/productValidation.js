export class InputValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'InputValidationError'
    this.status = 400
  }
}

const text = (value, field, max, required = false) => {
  if (value == null || value === '') {
    if (required) throw new InputValidationError(`${field} is required.`)
    return null
  }
  if (typeof value !== 'string') throw new InputValidationError(`${field} must be text.`)
  const result = value.trim()
  if (required && !result) throw new InputValidationError(`${field} is required.`)
  if (result.length > max) throw new InputValidationError(`${field} must be ${max} characters or fewer.`)
  return result || null
}

const positiveId = (value, field, optional = false) => {
  if ((value == null || value === '') && optional) return null
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id <= 0) throw new InputValidationError(`${field} must be a valid id.`)
  return id
}

const decimal = (value, field, { scale = 2, optional = false, positive = false } = {}) => {
  if ((value == null || value === '') && optional) return null
  const raw = String(value)
  const pattern = new RegExp(`^\\d{1,12}(?:\\.\\d{1,${scale}})?$`)
  if (!pattern.test(raw)) throw new InputValidationError(`${field} must be a non-negative number with up to ${scale} decimal places.`)
  if (positive && /^0+(?:\.0+)?$/.test(raw)) throw new InputValidationError(`${field} must be greater than zero.`)
  return raw
}

const boolean = (value, field, fallback = false) => {
  if (value == null) return fallback
  if (value === true || value === 1 || value === '1' || value === 'true') return true
  if (value === false || value === 0 || value === '0' || value === 'false') return false
  throw new InputValidationError(`${field} must be true or false.`)
}

export function validateProductInput(body = {}) {
  const gstRate = decimal(body.gstRate, 'GST rate', { optional: true })
  if (gstRate != null && Number(gstRate) > 100) throw new InputValidationError('GST rate must be between 0 and 100.')
  const baseUnitId = positiveId(body.baseUnitId, 'Base unit')
  const conversions = validateConversions(body.conversions || [], baseUnitId)
  return {
    name: text(body.name, 'Product name', 180, true),
    sku: text(body.sku, 'SKU', 64),
    barcode: text(body.barcode, 'Barcode', 128),
    categoryId: positiveId(body.categoryId, 'Category', true),
    brand: text(body.brand, 'Brand', 120),
    description: text(body.description, 'Description', 500),
    hsnCode: text(body.hsnCode, 'HSN code', 20),
    gstRate,
    taxInclusive: boolean(body.taxInclusive, 'Tax inclusive'),
    purchaseCost: decimal(body.purchaseCost, 'Purchase cost', { optional: true }),
    sellingPrice: decimal(body.sellingPrice, 'Selling price'),
    mrp: decimal(body.mrp, 'MRP', { optional: true }),
    baseUnitId,
    reorderLevel: decimal(body.reorderLevel ?? '0', 'Reorder level', { scale: 3 }),
    isActive: boolean(body.isActive, 'Active status', true),
    conversions,
  }
}

export function validateConversions(input, baseUnitId) {
  if (!Array.isArray(input) || input.length > 10) throw new InputValidationError('Conversions must be a list of at most 10 units.')
  const seen = new Set()
  return input.map((entry, index) => {
    const unitId = positiveId(entry?.unitId, `Conversion ${index + 1} unit`)
    if (unitId === Number(baseUnitId)) throw new InputValidationError('The base unit is implicit and cannot also be an alternate conversion.')
    if (seen.has(unitId)) throw new InputValidationError('Each alternate unit can be added only once.')
    seen.add(unitId)
    return { unitId, conversionToBase: decimal(entry?.conversionToBase, `Conversion ${index + 1} factor`, { scale: 6, positive: true }) }
  })
}

export { positiveId }
