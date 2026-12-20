import { fromNodeHeaders } from "better-auth/node";
import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error.js";
import type { CustomerAuth } from "../modules/auth/customer-auth.js";

export interface AuthenticatedCustomer {
  id: string;
  name: string;
  email: string;
  sessionId: string;
}

export function requireCustomer(auth: CustomerAuth): RequestHandler {
  return async (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      if (!session) {
        next(
          new AppError({
            statusCode: 401,
            code: "UNAUTHENTICATED",
            message: "Authentication is required.",
          }),
        );
        return;
      }

      const customer: AuthenticatedCustomer = {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        sessionId: session.session.id,
      };
      res.locals["customer"] = customer;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function getCustomer(res: { locals: Record<string, unknown> }): AuthenticatedCustomer {
  return res.locals["customer"] as AuthenticatedCustomer;
}
