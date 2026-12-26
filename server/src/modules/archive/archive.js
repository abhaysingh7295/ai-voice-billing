const serializeInvoice = row => ({
  id: row.invoice_number,
  customer: row.customer_name,
  initials: row.customer_name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase(),
  color: 'mint',
  email: row.customer_email || '',
  amount: Number(row.total),
  date: new Date(row.issue_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
  due: new Date(row.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
  status: row.status,
  items: `${row.description} · 1 item`,
})

export function registerArchiveRoutes(app, pool) {
  app.get('/api/invoices', async (req, res, next) => {
    try {
      const { status, search } = req.query
      const conditions = []
      const values = []
      if (status && status !== 'All invoices') { conditions.push('i.status = ?'); values.push(status) }
      if (search) { conditions.push('(i.invoice_number LIKE ? OR c.name LIKE ?)'); values.push(`%${search}%`, `%${search}%`) }
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
      const [rows] = await pool.execute(
        `SELECT i.invoice_number, c.name AS customer_name, c.email AS customer_email,
                i.total, i.issue_date, i.due_date, i.status,
                COALESCE((SELECT description FROM invoice_items WHERE invoice_id = i.id ORDER BY id LIMIT 1), 'Professional services') AS description
         FROM invoices i JOIN clients c ON c.id = i.client_id ${where}
         ORDER BY i.created_at DESC LIMIT 100`, values,
      )
      res.json(rows.map(serializeInvoice))
    } catch (error) { next(error) }
  })
}
