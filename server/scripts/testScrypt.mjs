import { randomBytes, scryptSync } from 'node:crypto'
const salt = randomBytes(16)
const key = scryptSync('DemoOwner123!', salt, 64, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
console.log(key.length)
