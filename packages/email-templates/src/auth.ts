import type { AuthEmailEvent } from "@aura/contracts";
import { escapeHtml, renderBaseEmailLayout, type EmailMessage } from "./index.js";

function renderActionButton(label: string, url: string): string {
  const safeUrl = escapeHtml(url);
  return `<p style="margin:24px 0;">
    <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background:#111111;color:#FFFFFF;text-decoration:none;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;">
      ${escapeHtml(label)}
    </a>
  </p>
  <p style="margin:12px 0 0;font-size:12px;color:#6B6B6B;word-break:break-all;">
    Or copy this link into your browser:<br />${safeUrl}
  </p>`;
}

export function renderAuthEmail(event: AuthEmailEvent): EmailMessage {
  const safeName = escapeHtml(event.name);

  switch (event.type) {
    case "customer.verify-email":
      return renderBaseEmailLayout({
        title: "Verify your email — Aura Elite Clothing",
        bodyHtml: `<h1 style="margin:0 0 16px;font-size:20px;font-weight:500;">Welcome, ${safeName}</h1>
          <p style="margin:0;font-size:14px;line-height:1.6;">Please confirm your email address to activate your Aura Elite Clothing account.</p>
          ${renderActionButton("Verify email", event.url)}
          <p style="margin:24px 0 0;font-size:12px;color:#6B6B6B;">If you did not create this account, you can safely ignore this email.</p>`,
        bodyText: `Welcome, ${event.name}.\n\nVerify your email address by opening:\n${event.url}\n\nIf you did not create this account, you can ignore this email.`,
      });

    case "customer.reset-password":
      return renderBaseEmailLayout({
        title: "Reset your password — Aura Elite Clothing",
        bodyHtml: `<h1 style="margin:0 0 16px;font-size:20px;font-weight:500;">Reset your password</h1>
          <p style="margin:0;font-size:14px;line-height:1.6;">Hello ${safeName}, we received a request to reset your password. This link expires in 1 hour and can only be used once.</p>
          ${renderActionButton("Reset password", event.url)}
          <p style="margin:24px 0 0;font-size:12px;color:#6B6B6B;">If you did not request a password reset, you can safely ignore this email.</p>`,
        bodyText: `Hello ${event.name},\n\nReset your password (expires in 1 hour) by opening:\n${event.url}\n\nIf you did not request this, you can ignore this email.`,
      });

    case "staff.set-password":
      return renderBaseEmailLayout({
        title: "Set up your admin password — Aura Elite Clothing",
        bodyHtml: `<h1 style="margin:0 0 16px;font-size:20px;font-weight:500;">Admin account invitation</h1>
          <p style="margin:0;font-size:14px;line-height:1.6;">Hello ${safeName}, an admin account has been created for you. Set your password using the link below (expires in 24 hours). You will be asked to set up an authenticator app on first login.</p>
          ${renderActionButton("Set password", event.url)}
          <p style="margin:24px 0 0;font-size:12px;color:#6B6B6B;">If you were not expecting this invitation, contact your store administrator.</p>`,
        bodyText: `Hello ${event.name},\n\nSet your admin password (expires in 24 hours) by opening:\n${event.url}\n\nYou will be asked to set up an authenticator app on first login.`,
      });

    case "staff.reset-password":
      return renderBaseEmailLayout({
        title: "Reset your admin password — Aura Elite Clothing",
        bodyHtml: `<h1 style="margin:0 0 16px;font-size:20px;font-weight:500;">Admin password reset</h1>
          <p style="margin:0;font-size:14px;line-height:1.6;">Hello ${safeName}, we received a request to reset your Aura Elite Clothing admin password. This link expires in 1 hour and can only be used once.</p>
          ${renderActionButton("Reset admin password", event.url)}
          <p style="margin:24px 0 0;font-size:12px;color:#6B6B6B;">If you did not request this reset, contact another administrator immediately.</p>`,
        bodyText: `Hello ${event.name},\n\nReset your Aura Elite Clothing admin password (expires in 1 hour) by opening:\n${event.url}\n\nIf you did not request this, contact another administrator immediately.`,
      });

    case "customer.signup-attempt":
      return renderBaseEmailLayout({
        title: "Someone tried to sign up with your email — Aura Elite Clothing",
        bodyHtml: `<h1 style="margin:0 0 16px;font-size:20px;font-weight:500;">Sign-up attempt notice</h1>
          <p style="margin:0;font-size:14px;line-height:1.6;">Hello ${safeName}, someone attempted to register a new account using this email address. Your existing account is unchanged.</p>
          <p style="margin:16px 0 0;font-size:14px;line-height:1.6;">If this was you, sign in or use "Forgot password" on the storefront.</p>`,
        bodyText: `Hello ${event.name},\n\nSomeone attempted to register a new account using this email address. Your existing account is unchanged.\nIf this was you, sign in or use Forgot password on the storefront.`,
      });

    case "staff.mfa-reset":
      return renderBaseEmailLayout({
        title: "Your admin MFA was reset — Aura Elite Clothing",
        bodyHtml: `<h1 style="margin:0 0 16px;font-size:20px;font-weight:500;">Two-factor authentication reset</h1>
          <p style="margin:0;font-size:14px;line-height:1.6;">Hello ${safeName}, two-factor authentication was reset on your Aura Elite Clothing admin account and all active sessions have been signed out.</p>
          <p style="margin:16px 0 0;font-size:14px;line-height:1.6;">Next time you sign in, you will need to enrol a new authenticator app. If you did not request this, contact another administrator immediately.</p>`,
        bodyText: `Hello ${event.name},\n\nTwo-factor authentication was reset on your Aura Elite Clothing admin account and all active sessions have been signed out. Next time you sign in, enrol a new authenticator app.`,
      });
  }
}
