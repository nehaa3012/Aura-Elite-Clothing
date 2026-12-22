export interface EmailMessage {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

export function renderBaseEmailLayout(params: {
  title: string;
  bodyHtml: string;
  bodyText: string;
}): EmailMessage {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(params.title)}</title>
  </head>
  <body style="margin:0;padding:32px;background:#F7F5F0;color:#111111;font-family:Manrope,Arial,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E2DC;padding:32px;">
      <p style="margin:0 0 24px;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;color:#111111;border-bottom:1px solid #E5E2DC;padding-bottom:16px;">
        Aura Elite Clothing
      </p>
      ${params.bodyHtml}
      <p style="margin:32px 0 0;padding-top:16px;border-top:1px solid #E5E2DC;font-size:12px;color:#6B6B6B;">
        Aura Elite Clothing — Modern Luxury Apparel, India.
      </p>
    </div>
  </body>
</html>`;

  return {
    subject: params.title,
    html,
    text: params.bodyText,
  };
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export { renderAuthEmail } from "./auth.js";
