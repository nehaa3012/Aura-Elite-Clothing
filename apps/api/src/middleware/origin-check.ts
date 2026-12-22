import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error.js";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function requireOrigin(allowed: string): RequestHandler {
  return (req, res, next) => {
    if (!WRITE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const origin = req.header("origin");
    if (!origin || origin !== allowed) {
      res.setHeader("Cache-Control", "no-store");
      next(
        new AppError({
          statusCode: 403,
          code: "CSRF_INVALID",
          message: "Request origin is not allowed.",
        }),
      );
      return;
    }

    next();
  };
}
