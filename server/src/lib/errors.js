// One error shape for the whole API (docs/08 §1.1):
// { "error": { "code": "SLOT_TAKEN", "message": "...", "details": {...} } }
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export const notFound = (what = 'Not found') => new ApiError(404, 'NOT_FOUND', what)
export const badRequest = (message, fields) => new ApiError(400, 'VALIDATION_ERROR', message, fields ? { fields } : undefined)

// Last middleware: turns any thrown error into the JSON shape. Express 5 passes
// rejected promises from async handlers here automatically.
export function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) } })
  }
  if (err?.name === 'ValidationError') {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Some fields are invalid', details: { fields: Object.keys(err.errors) } } })
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Body must be valid JSON' } })
  }
  console.error(err)
  return res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } })
}
