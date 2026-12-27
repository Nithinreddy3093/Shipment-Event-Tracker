import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';

const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9._-]{1,128}$/;

function resolveRequestId(incoming: string | undefined): string {
  if (incoming && SAFE_REQUEST_ID_REGEX.test(incoming.trim())) {
    return incoming.trim();
  }
  return crypto.randomUUID();
}

/**
 * Assigns/echoes `X-Request-Id` on every response and emits a single structured JSON log line per
 * completed request outside of Jest runs.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const requestId = resolveRequestId(req.header('X-Request-Id'));
  const startMs = Date.now();

  res.setHeader('X-Request-Id', requestId);
  res.locals.requestId = requestId;

  res.on('finish', () => {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const entry = {
      level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      request_id: requestId,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      duration_ms: Date.now() - startMs,
    };
    console.info(JSON.stringify(entry));
  });

  next();
}
