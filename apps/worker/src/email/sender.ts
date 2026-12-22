import nodemailer, { type Transporter } from "nodemailer";
import type { WorkerEnv } from "@aura/config";
import type { EmailMessage } from "@aura/email-templates";

export interface EmailSender {
  send(to: string, message: EmailMessage, eventId: string): Promise<void>;
}

export class SmtpEmailSender implements EmailSender {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(options: {
    host: string;
    port: number;
    user?: string;
    password?: string;
    from: string;
  }) {
    this.from = options.from;
    this.transporter = nodemailer.createTransport({
      host: options.host,
      port: options.port,
      secure: options.port === 465,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      ...(options.user
        ? {
            auth: {
              user: options.user,
              pass: options.password ?? "",
            },
          }
        : {}),
    });
  }

  async send(to: string, message: EmailMessage, eventId: string): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      headers: {
        "X-Aura-Event-Id": eventId,
      },
    });
  }
}

export class ResendEmailSender implements EmailSender {
  private readonly apiKey: string;
  private readonly from: string;

  constructor(options: { apiKey: string; from: string }) {
    this.apiKey = options.apiKey;
    this.from = options.from;
  }

  async send(to: string, message: EmailMessage, eventId: string): Promise<void> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": eventId,
      },
      body: JSON.stringify({
        from: this.from,
        to: [to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });

    if (!response.ok) {
      throw new Error(`Resend API error: HTTP ${response.status}`);
    }
  }
}

export function createEmailSender(env: WorkerEnv): EmailSender {
  if (env.EMAIL_PROVIDER === "resend") {
    if (!env.RESEND_API_KEY) {
      throw new Error("RESEND_API_KEY is required when EMAIL_PROVIDER=resend");
    }
    return new ResendEmailSender({
      apiKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM,
    });
  }

  if (!env.SMTP_HOST) {
    throw new Error("SMTP_HOST is required when EMAIL_PROVIDER=smtp");
  }
  return new SmtpEmailSender({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    user: env.SMTP_USER,
    password: env.SMTP_PASSWORD,
    from: env.EMAIL_FROM,
  });
}
