import { readFile } from 'node:fs/promises'
import mysql from 'mysql2/promise'

const host = process.env.DB_HOST || '127.0.0.1'
const port = Number(process.env.DB_PORT || 3306)
const user = process.env.DB_USER || 'root'
const password = process.env.DB_PASSWORD || ''

const connection = await mysql.createConnection({ host, port, user, password, multipleStatements: true })
try {
  const sql = await readFile(new URL('../sql/schema.sql', import.meta.url), 'utf8')
  await connection.query(sql)
  console.log('Baseline schema is present; no existing rows were reset or dropped.')
} finally {
  await connection.end()
}
