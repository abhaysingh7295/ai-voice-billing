const badRequest = message => Object.assign(new Error(message), { status: 400 })
export const qty = value => {
  const match = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(String(value))
  if (!match) throw badRequest('Quantity must be positive and have at most 3 decimal places.')
  const milli = BigInt(match[1]) * 1000n + BigInt((match[2] || '').padEnd(3, '0') || 0)
  if (milli <= 0n || milli > 999999999999n) throw badRequest('Quantity is outside the supported range.')
  return { milli, value: `${match[1]}.${(match[2] || '').padEnd(3, '0')}` }
}
const factorMicros = value => {
  const match = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(String(value))
  if (!match) throw badRequest('Unit conversion is invalid.')
  return BigInt(match[1]) * 1000000n + BigInt((match[2] || '').padEnd(6, '0') || 0)
}
const parseMicros = value => {
  const match = /^(-?\d{1,12})(?:\.(\d{1,6}))?$/.exec(String(value))
  if (!match) throw new Error('Database returned an invalid stock quantity.')
  return BigInt(match[1]) * 1000000n + (BigInt((match[2] || '').padEnd(6, '0') || 0) * (match[1].startsWith('-') ? -1n : 1n))
}
export const formatMicros = value => `${value < 0n ? '-' : ''}${(value < 0n ? -value : value) / 1000000n}.${String((value < 0n ? -value : value) % 1000000n).padStart(6, '0')}`
export const baseMicros = (quantity, factor) => (qty(quantity).milli * factorMicros(factor) + 500n) / 1000n

export async function getBalanceMicros(connection, productId) {
  const [rows] = await connection.execute(
    `SELECT COALESCE(SUM(CASE movement_type
       WHEN 'opening' THEN quantity_base WHEN 'purchase_in' THEN quantity_base
       WHEN 'sale_return_in' THEN quantity_base WHEN 'adjustment_in' THEN quantity_base
       WHEN 'sale_out' THEN -quantity_base WHEN 'purchase_return_out' THEN -quantity_base
       WHEN 'adjustment_out' THEN -quantity_base ELSE 0 END), 0) AS onHand
     FROM inventory_movements WHERE product_id = ?`, [productId],
  )
  return parseMicros(rows[0].onHand)
}
