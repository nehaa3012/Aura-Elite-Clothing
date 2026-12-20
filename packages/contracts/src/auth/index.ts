import { z } from "zod";

const httpUrlSchema = z.url().refine(
  (value) => {
    try {
      const protocol = new URL(value).protocol;
      return protocol === "https:" || protocol === "http:";
    } catch {
      return false;
    }
  },
  { message: "Email action URL must use http or https protocol." },
);

export const authEmailEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.enum([
      "customer.verify-email",
      "customer.reset-password",
      "staff.set-password",
      "staff.reset-password",
    ]),
    to: z.email(),
    name: z.string().min(1),
    url: httpUrlSchema,
  }),
  z.strictObject({
    type: z.enum(["customer.signup-attempt", "staff.mfa-reset"]),
    to: z.email(),
    name: z.string().min(1),
  }),
]);

export type AuthEmailEvent = z.infer<typeof authEmailEventSchema>;

export const meResponseSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
});

export type MeResponse = z.infer<typeof meResponseSchema>;
