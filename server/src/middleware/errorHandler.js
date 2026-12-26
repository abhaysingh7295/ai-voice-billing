import multer from 'multer'

export function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error)
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' })
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' })
  console.error('API request failed', { errorType: error?.name || 'Error' })
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE'
    return res.status(tooLarge ? 413 : 400).json({ error: tooLarge
      ? `Recording exceeds the ${process.env.VOICE_MAX_UPLOAD_MB || 10} MB upload limit.`
      : 'The audio upload is invalid.' })
  }
  if (error?.message?.startsWith('Multipart:')) return res.status(400).json({ error: 'The audio upload is malformed.' })
  res.status(500).json({ error: 'Something went wrong while processing the request.' })
}
