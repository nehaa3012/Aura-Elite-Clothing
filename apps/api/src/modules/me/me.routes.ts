import { Router } from "express";
import { requireCustomer } from "../../middleware/require-customer.js";
import type { CustomerAuth } from "../auth/customer-auth.js";
import { handleGetMe } from "./me.controller.js";

export function createMeRouter(customerAuth: CustomerAuth): Router {
  const router = Router();
  router.get("/", requireCustomer(customerAuth), handleGetMe);
  return router;
}
