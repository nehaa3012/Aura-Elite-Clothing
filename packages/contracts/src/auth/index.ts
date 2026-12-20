import { z } from "zod";

export const authEmailEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.enum(["customer.verify-email", "customer.reset-password", "staff.set-password"]),
    to: z.email(),
    name: z.string().min(1),
    url: z.url(),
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
