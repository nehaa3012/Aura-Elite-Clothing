import type { NextFunction, Request, Response } from "express";
import { stripQuery, type Logger } from "@aura/logger";
import { ZodError, z } from "zod";
import { AppError } from "../errors/app-error.js";
import { getRequestId } from "./request-id.js";

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(
    new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "The requested resource was not found.",
    }),
  );
}

export function createErrorHandler(logger: Logger) {
  return (err: unknown, req: Request, res: Response, next: NextFunction): void => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const requestId = getRequestId(res);
    const cleanPath = stripQuery(req.originalUrl);
    if (
      cleanPath.startsWith("/api/v1/auth") ||
      cleanPath.startsWith("/api/v1/me") ||
      cleanPath.startsWith("/api/v1/admin")
    ) {
      res.setHeader?.("Cache-Control", "no-store");
    }

    if (err instanceof AppError) {
      if (!err.isOperational) {
        logger.error({ err, requestId, path: cleanPath }, "Non-operational AppError");
      }
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
          requestId,
        },
      });
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: z.treeifyError(err),
          requestId,
        },
      });
      return;
    }

    if (err !== null && typeof err === "object") {
      const bodyErr = err as { type?: unknown; status?: unknown; statusCode?: unknown };
      if (
        bodyErr.type === "entity.parse.failed" ||
        (err instanceof SyntaxError && (bodyErr.status === 400 || bodyErr.statusCode === 400))
      ) {
        res.status(400).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid JSON request body.",
            requestId,
          },
        });
        return;
      }
      if (
        bodyErr.type === "entity.too.large" ||
        bodyErr.status === 413 ||
        bodyErr.statusCode === 413
      ) {
        res.status(413).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request payload is too large.",
            requestId,
          },
        });
        return;
      }
    }

    logger.error({ err, requestId, path: cleanPath }, "Unhandled API error");
    res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
        requestId,
      },
    });
  };
}
