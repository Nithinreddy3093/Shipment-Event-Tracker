import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/errors';

interface BodyParserSyntaxError extends SyntaxError {
  status?: number;
  body?: unknown;
}

function isMalformedJsonError(err: unknown): err is BodyParserSyntaxError {
  return (
    err instanceof SyntaxError &&
    typeof (err as BodyParserSyntaxError).status === 'number' &&
    (err as BodyParserSyntaxError).status === 400 &&
    'body' in err
  );
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: 'The requested endpoint does not exist. Check the URL and HTTP method and try again.',
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (isMalformedJsonError(err)) {
    res.status(400).json({
      error: 'Request body must be valid JSON. Fix the syntax and try again.',
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        error: 'The request conflicts with an existing record. Check unique values and try again.',
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        error: 'The requested record was not found. Check the identifier and try again.',
      });
      return;
    }
    console.error('Unhandled database error:', err.code);
    res.status(500).json({
      error: 'Something went wrong while saving your request. Please try again later.',
    });
    return;
  }

  console.error('Unhandled server error:', err instanceof Error ? err.message : 'Unknown error');
  res.status(500).json({
    error: 'Something went wrong on the server. Please try again later.',
  });
}
