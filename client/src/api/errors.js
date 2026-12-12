// One error type for both stores, with the same fields as the server's JSON errors.
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Field errors ({ field: CODE }) from a validation error, or an empty object. */
export const fieldErrors = (err) => (err?.code === 'VALIDATION_ERROR' ? err.details?.fields ?? {} : {});
