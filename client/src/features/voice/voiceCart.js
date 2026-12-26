export function applyVoiceLines(lines, proposed, operation = 'add') {
  if (!proposed.length || proposed.some(item => !item.productId)) throw new Error('Choose a matching product first.')
  if (operation === 'add') {
    if (lines.length + proposed.length > 100) throw new Error('A draft can contain at most 100 lines.')
    return [...lines, ...proposed]
  }
  if (!['set', 'remove'].includes(operation) || proposed.length !== 1) throw new Error('Edit one product at a time.')
  const [change] = proposed
  const targets = lines.filter(line => String(line.productId) === String(change.productId))
  if (!targets.length) throw new Error('That product is not on this bill. The draft is unchanged.')
  if (targets.length > 1) throw new Error('That product appears more than once. Choose the line to edit manually.')
  if (operation === 'remove') return lines.filter(line => line !== targets[0])
  if (change.unitId && String(targets[0].unitId) !== String(change.unitId)) {
    throw new Error('The spoken unit differs from the bill. Change the unit manually or repeat the current unit.')
  }
  return lines.map(line => line === targets[0] ? { ...line, quantity: change.quantity } : line)
}
