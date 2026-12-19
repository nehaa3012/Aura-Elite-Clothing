import type { NextFunction, Request, Response } from "express";
import { generateUuidV7 } from "@aura/utils";

const REQUEST_ID_HEADER = "x-request-id";
const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9._-]{1,128}$/;

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header(REQUEST_ID_HEADER);
  const requestId = incoming && SAFE_REQUEST_ID_REGEX.test(incoming) ? incoming : generateUuidV7();

  res.locals["requestId"] = requestId;
  res.setHeader(REQUEST_ID_HEADER, requestId);
  next();
}

export function getRequestId(res: Response): string {
  const id = res.locals["requestId"];
  return typeof id === "string" ? id : "unknown";
}
