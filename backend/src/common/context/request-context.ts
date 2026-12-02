import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';
import { resolveRequestId } from '../logging/request-id';

/**
 * Per-request metadata available anywhere in the call chain (audit writer, security events)
 * without threading it through every function signature.
 */
export interface RequestContextStore {
  requestId: string;
  ip: string | null;
  userAgent: string | null;
  /** Set by AuthGuard once the caller is authenticated. */
  actorUserId: string | null;
}

const storage = new AsyncLocalStorage<RequestContextStore>();

export const RequestContext = {
  current(): RequestContextStore | undefined {
    return storage.getStore();
  },
  setActor(userId: string): void {
    const store = storage.getStore();
    if (store) store.actorUserId = userId;
  },
  /** Runs `fn` with an explicit context (CLI scripts, background jobs, tests). */
  run<T>(store: RequestContextStore, fn: () => T): T {
    return storage.run(store, fn);
  },
};

/** Express middleware; must run before anything that reads RequestContext. */
export function requestContextMiddleware(req: Request & { id?: string }, res: Response, next: NextFunction): void {
  const requestId = typeof req.id === 'string' ? req.id : resolveRequestId(req, res);
  req.id = requestId;
  const ua = req.headers['user-agent'];
  storage.run(
    { requestId, ip: req.ip ?? null, userAgent: typeof ua === 'string' ? ua.slice(0, 255) : null, actorUserId: null },
    next,
  );
}
