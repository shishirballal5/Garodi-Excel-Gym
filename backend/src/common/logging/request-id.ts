import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const REQUEST_ID_HEADER = 'x-request-id';

/** Accept a caller-supplied ID only if it is short and safe to echo into logs and headers. */
const SAFE_ID = /^[A-Za-z0-9._-]{8,128}$/;

/**
 * Correlation ID for a request: reuses a well-formed inbound X-Request-Id (e.g. from a proxy),
 * otherwise generates a UUID. Always echoed back in the response header.
 */
export function resolveRequestId(req: IncomingMessage, res: ServerResponse): string {
  const inbound = req.headers[REQUEST_ID_HEADER];
  const candidate = Array.isArray(inbound) ? inbound[0] : inbound;
  const id = candidate && SAFE_ID.test(candidate) ? candidate : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}
