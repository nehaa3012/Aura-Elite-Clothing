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
  "url",
  "to",
  "code",
  "backupCodes",
  "totpURI",
  "*.password",
  "*.passwordHash",
  "*.token",
  "*.authorization",
  "*.cookie",
  "*.email",
  "*.phone",
  "*.address",
  "*.razorpaySignature",
  "*.url",
  "*.to",
  "*.code",
  "*.backupCodes",
  "*.totpURI",
];

/**
 * Strips the query string and fragment from a request URL before logging
 * so magic-link / verification / reset tokens never hit logs.
 */
export function stripQuery(url: string): string {
  const queryIdx = url.indexOf("?");
  const hashIdx = url.indexOf("#");
  let cut = url.length;
  if (queryIdx !== -1 && queryIdx < cut) cut = queryIdx;
  if (hashIdx !== -1 && hashIdx < cut) cut = hashIdx;
  return url.slice(0, cut);
}

export interface CreateLoggerOptions {
  service: string;
  env: string;
  level?: string;
  destination?: pino.DestinationStream;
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

  return options.destination ? pino(config, options.destination) : pino(config);
}

export type { Logger };
