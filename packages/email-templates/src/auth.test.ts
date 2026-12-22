import { describe, expect, it } from "vitest";
import { renderAuthEmail } from "./auth.js";

describe("auth email templates", () => {
  it("escapes HTML in user names and URLs", () => {
    const message = renderAuthEmail({
      type: "customer.verify-email",
      to: "asha@example.com",
      name: '<script>alert("xss")</script>',
      url: 'https://auraelite.in/verify-email?token=abc" onclick="evil()',
    });

    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(message.html).not.toContain('onclick="evil()');
    expect(message.text).toContain("https://auraelite.in/verify-email?token=abc");
  });

  it("renders all five auth email variants", () => {
    const cases = [
      {
        type: "customer.verify-email" as const,
        to: "a@example.com",
        name: "Asha",
        url: "https://auraelite.in/verify-email?token=1",
      },
      {
        type: "customer.reset-password" as const,
        to: "a@example.com",
        name: "Asha",
        url: "https://auraelite.in/reset-password?token=2",
      },
      {
        type: "staff.set-password" as const,
        to: "admin@example.com",
        name: "Admin",
        url: "https://admin.auraelite.in/reset-password?token=3",
      },
      {
        type: "customer.signup-attempt" as const,
        to: "a@example.com",
        name: "Asha",
      },
      {
        type: "staff.mfa-reset" as const,
        to: "admin@example.com",
        name: "Admin",
      },
    ];

    for (const event of cases) {
      const rendered = renderAuthEmail(event);
      expect(rendered.subject.length).toBeGreaterThan(5);
      expect(rendered.html).toContain("Aura Elite Clothing");
      expect(rendered.text.length).toBeGreaterThan(10);
    }
  });
});
