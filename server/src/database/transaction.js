// Use one connection for all business writes and their audit record.
// Callers send the HTTP response only after the commit succeeds.
export async function withTransaction(pool, work, { readCommitted = false } = {}) {
  const connection = await pool.getConnection()
  try {
    if (readCommitted) await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')
    await connection.beginTransaction()
    try {
      const result = await work(connection)
      await connection.commit()
      return result
    } catch (error) {
      await connection.rollback()
      throw error
    }
  } finally {
    connection.release()
  }
}
