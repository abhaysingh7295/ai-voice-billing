export async function insertMutationAudit(connection, req, statusCode) {
  await connection.execute(
    'INSERT INTO audit_events (actor_user_id, event_type, http_method, route_path, response_status) VALUES (?, ?, ?, ?, ?)',
    [req.auth?.id || null, `http.${req.method.toLowerCase()}`, req.method, req.path.slice(0, 255), statusCode],
  )
}
