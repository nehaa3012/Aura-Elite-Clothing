import type { MeResponse } from "@aura/contracts";
import type { AuthenticatedCustomer } from "../../middleware/require-customer.js";

export function getCustomerProfile(customer: AuthenticatedCustomer): MeResponse {
  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
  };
}
