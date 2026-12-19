import type { ApiErrorCode } from "@aura/contracts";

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ApiErrorCode;
  readonly details?: unknown;
  readonly isOperational: boolean;

  constructor(params: {
    statusCode: number;
    code: ApiErrorCode;
    message: string;
    details?: unknown;
    isOperational?: boolean;
  }) {
    super(params.message);
    this.name = "AppError";
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.details = params.details;
    this.isOperational = params.isOperational ?? true;
  }
}
