import { Router } from "express";
import { createMediaController } from "./media.controller.js";
import type { MediaServiceDeps } from "./media.service.js";

export function createMediaRouter(deps: MediaServiceDeps): Router {
  const router = Router();
  const controller = createMediaController(deps);

  router.post("/presign", controller.presign);
  router.post("/:id/confirm", controller.confirm);
  router.get("/:id", controller.getById);
  router.patch("/:id/metadata", controller.updateMetadata);
  router.post("/products/:productId/attach", controller.attach);
  router.patch("/products/:productId/reorder", controller.reorder);
  router.delete("/products/:productId/:productMediaId", controller.detach);

  return router;
}
