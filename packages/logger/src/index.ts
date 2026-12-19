import pino, { type Logger, type LoggerOptions } from "pino";

export const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  "password",
  "passwordHash",
  "token",
  "tokenHash",
  "secret",
  "mfaSecret",
  "razorpaySignature",
  "email",
  "phone",
  "*.password",
  "*.passwordHash",
  "*.token",
  "*.authorization",
  "*.cookie",
  "*.email",
  "*.phone",
  "*.address",
  "*.razorpaySignature",
];

export interface CreateLoggerOptions {
  service: string;
  env: string;
  level?: string;
}

export function createLogger(options: CreateLoggerOptions): Logger {
  const isDev = options.env === "development";

  const config: LoggerOptions = {
    level: options.level ?? (isDev ? "debug" : "info"),
    base: {
      service: options.service,
      env: options.env,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: REDACT_PATHS,
      censor: "[REDACTED]",
    },
    ...(isDev
      ? {
          transport: {
            target: "pino-pretty",
            options: {
              colorize: true,
              translateTime: "SYS:HH:MM:ss.l",
              ignore: "pid,hostname",
            },
          },
        }
      : {}),
  };

  return pino(config);
}

export type { Logger };
