import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { registerInvoiceDraftRoutes } from '../src/modules/billing/invoiceDrafts.js'
import { registerShopInventoryRoutes } from '../src/modules/inventory/shopInventory.js'

const product = {
  id: 2, name: 'Test product', baseUnitPrice: '10.00', hsnCode: null, gstRate: null,
  taxInclusive: 0, baseUnitId: 1, baseUnitCode: 'ea', baseUnitLabel: 'Each',
}

async function requestWithAuditFailure(register, method, path, body, connectionQuery) {
  const transaction = { committed: false, rolledBack: false }
  const connection = {
    async beginTransaction() {},
    async execute(sql) {
      if (sql.includes('INSERT INTO audit_events')) throw new Error('audit insert unavailable')
      return connectionQuery(sql)
    },
    async commit() { transaction.committed = true },
    async rollback() { transaction.rolledBack = true },
    release() {},
  }
  const pool = {
    async getConnection() { return connection },
    async execute(sql) {
      if (sql.includes('WHERE idempotency_key')) return [[]]
      throw new Error(`Unexpected pool query: ${sql}`)
    },
  }
  const app = express().use(express.json())
  register(app, pool)
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }))
  const server = app.listen(0)
  try {
    await new Promise(resolve => server.once('listening', resolve))
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'audit-test-key-0001' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    assert.equal(response.status, 500, `${method} ${path} should fail when audit persistence fails`)
    assert.equal(transaction.committed, false, `${method} ${path} must not commit`)
    assert.equal(transaction.rolledBack, true, `${method} ${path} must roll back`)
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
}

test('shop profile update rolls back when the audit insert fails', async () => {
  await requestWithAuditFailure(registerShopInventoryRoutes, 'PUT', '/api/settings/shop', { shopName: 'Shop' }, async () => [{ affectedRows: 1 }, []])
})

test('inventory opening and adjustment movements roll back when the audit insert fails', async () => {
  const inventoryQuery = async sql => {
    if (sql.includes('FROM products')) return [[product], []]
    if (sql.includes('idempotency_key = ? FOR UPDATE')) return [[], []]
    if (sql.includes('COUNT(*)')) return [[{ count: 0 }], []]
    if (sql.includes('INSERT INTO inventory_movements')) return [{ insertId: 8 }, []]
    throw new Error(`Unexpected connection query: ${sql}`)
  }
  await requestWithAuditFailure(registerShopInventoryRoutes, 'POST', '/api/inventory/opening', {
    productId: 2, unitId: 1, quantity: '3', reason: 'Opening count',
  }, inventoryQuery)
  await requestWithAuditFailure(registerShopInventoryRoutes, 'POST', '/api/inventory/adjustments', {
    productId: 2, unitId: 1, quantity: '1', direction: 'in', reason: 'Stock correction',
  }, async sql => sql.includes('COUNT(*)') ? [[{ count: 1 }], []] : inventoryQuery(sql))
})

test('POS draft create, edit, and cancel roll back when the audit insert fails', async () => {
  const input = { items: [{ productId: 2, unitId: 1, quantity: '1' }] }
  await requestWithAuditFailure(registerInvoiceDraftRoutes, 'POST', '/api/invoices/drafts', input, async sql => {
    if (sql.includes('FROM products p JOIN units')) return [[product], []]
    if (sql.includes('INSERT INTO invoice_drafts')) return [{ insertId: 9 }, []]
    if (sql.includes('INSERT INTO invoice_draft_items')) return [{ insertId: 10 }, []]
    throw new Error(`Unexpected connection query: ${sql}`)
  })

  await requestWithAuditFailure(registerInvoiceDraftRoutes, 'PUT', '/api/invoices/drafts/draft-id', { ...input, expectedVersion: 1 }, async sql => {
    if (sql.includes('SELECT status, version, created_by')) return [[{ status: 'open', version: 1, created_by: 1 }], []]
    if (sql.includes('FROM products p JOIN units')) return [[product], []]
    if (sql.includes('UPDATE invoice_drafts')) return [{ affectedRows: 1 }, []]
    if (sql.includes('DELETE FROM invoice_draft_items')) return [{ affectedRows: 1 }, []]
    if (sql.includes('INSERT INTO invoice_draft_items')) return [{ insertId: 10 }, []]
    throw new Error(`Unexpected connection query: ${sql}`)
  })

  await requestWithAuditFailure(registerInvoiceDraftRoutes, 'POST', '/api/invoices/drafts/draft-id/cancel', undefined, async sql => {
    if (sql.includes('SELECT status, created_by')) return [[{ status: 'open', created_by: 1 }], []]
    if (sql.includes('UPDATE invoice_drafts')) return [{ affectedRows: 1 }, []]
    throw new Error(`Unexpected connection query: ${sql}`)
  })
})
