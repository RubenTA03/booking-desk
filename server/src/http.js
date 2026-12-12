// Small HTTP helpers shared by the routers.
import { ServiceError } from '../../shared/service.js';

/**
 * Wraps a route handler (sync or async). Whatever it returns is sent as JSON;
 * any thrown error goes to the central error handler, so every error has the same shape.
 */
export const handle = (fn) => (req, res, next) => {
  Promise.resolve()
    .then(() => fn(req, res))
    .then((data) => {
      if (data === undefined) res.status(204).end();
      else res.json(data);
    })
    .catch(next);
};

export function sendError(res, status, code, message, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  res.status(status).json({ error });
}

/** Central error handler: converts every failure into { error: { code, message, details? } }. */
export function errorHandler(log) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, next) => {
    if (err instanceof ServiceError) return sendError(res, err.status, err.code, err.message, err.details);
    if (err.type === 'entity.parse.failed') return sendError(res, 400, 'INVALID_JSON', 'The request body is not valid JSON.');
    if (err.type === 'entity.too.large') return sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.');
    if (err.code === 'SQLITE_CONSTRAINT_TRIGGER' && String(err.message).includes('BOOKING_OVERLAP')) {
      return sendError(res, 409, 'BOOKING_CONFLICT', 'This resource is already booked at that time.');
    }
    // Other client errors raised by Express or body-parser (malformed %-encoding in the URL, unsupported
    // charset...): answer 4xx with a generic message instead of a 500, and without the library's text.
    const status = Number(err.status || err.statusCode);
    if (status >= 400 && status < 500) return sendError(res, status, 'BAD_REQUEST', 'The request is not valid.');
    log.error(err);
    return sendError(res, 500, 'INTERNAL', 'Something went wrong on the server.');
  };
}
