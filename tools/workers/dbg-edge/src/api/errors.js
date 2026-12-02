/**
 * The error of the /api routes: an HTTP status, a code and a message. A module of its own
 * (order 118), so outbound.js and http.js share it without an import cycle; http.js re-exports it.
 */
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

export default ApiError;
