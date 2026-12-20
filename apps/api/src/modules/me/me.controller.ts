import type { RequestHandler } from "express";
import { getCustomer } from "../../middleware/require-customer.js";
import { getCustomerProfile } from "./me.service.js";

export const handleGetMe: RequestHandler = (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(getCustomerProfile(getCustomer(res)));
};
