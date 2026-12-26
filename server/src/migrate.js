import 'dotenv/config'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pool } from './database/db.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const migrationsDirectory = path.join(here, '../sql/migrations')

async function migrate() {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(190) NOT NULL PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`)

  const files = (await readdir(migrationsDirectory)).filter(file => file.endsWith('.sql')).sort()
  for (const file of files) {
    const [applied] = await pool.execute('SELECT version FROM schema_migrations WHERE version = ?', [file])
    if (applied.length) continue
    const sql = await readFile(path.join(migrationsDirectory, file), 'utf8')
    for (const statement of sql.split(';').map(value => value.trim()).filter(Boolean)) await pool.query(statement)
    await pool.execute('INSERT INTO schema_migrations (version) VALUES (?)', [file])
    console.log(`Applied migration ${file}`)
  }
}

try {
  await migrate()
} catch (error) {
  console.error('Database migration failed', { errorType: error?.name || 'Error' })
  process.exitCode = 1
} finally {
  await pool.end()
}
