// Keep credentials on the same origin. Let fetch supply the boundary for audio.
export async function requestJson(path, { method = 'GET', body, key, signal } = {}) {
  const headers = {}
  const json = body !== undefined && !(body instanceof FormData)
  if (json) headers['Content-Type'] = 'application/json'
  if (key) headers['Idempotency-Key'] = key
  const response = await fetch(path, { method, headers, signal, body: json ? JSON.stringify(body) : body })
  const data = await response.json()
  if (!response.ok) {
    throw Object.assign(new Error(data.error || 'Request failed. Please try again.'), { status: response.status })
  }
  return data
}
