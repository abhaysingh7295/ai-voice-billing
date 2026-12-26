import { createHash } from 'node:crypto'

// Preserve the serialized request format used by existing idempotency records.
export function requestHash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}
