import type { RequestHandler } from "express";
import {
  attachProductMediaBodySchema,
  mediaIdParamsSchema,
  presignMediaBodySchema,
  productMediaItemParamsSchema,
  productMediaParamsSchema,
  reorderProductMediaBodySchema,
  updateMediaMetadataBodySchema,
} from "@aura/contracts";
import { getAdminAuditContext } from "../admin/admin-helpers.js";
import {
  attachProductMedia,
  confirmMediaUpload,
  detachProductMedia,
  getMediaAsset,
  presignMediaUpload,
  reorderProductMedia,
  updateMediaMetadata,
  type MediaServiceDeps,
} from "./media.service.js";

export function createMediaController(deps: MediaServiceDeps): {
  presign: RequestHandler;
  confirm: RequestHandler;
  getById: RequestHandler;
  updateMetadata: RequestHandler;
  attach: RequestHandler;
  reorder: RequestHandler;
  detach: RequestHandler;
} {
  return {
    presign: async (req, res) => {
      const body = presignMediaBodySchema.parse(req.body);
      const result = await presignMediaUpload(deps, body, getAdminAuditContext(deps, req, res));
      res.status(201).json(result);
    },

    confirm: async (req, res) => {
      const { id } = mediaIdParamsSchema.parse(req.params);
      const result = await confirmMediaUpload(deps, id, getAdminAuditContext(deps, req, res));
      res.status(result.enqueued ? 202 : 200).json(result);
    },

    getById: async (req, res) => {
      const { id } = mediaIdParamsSchema.parse(req.params);
      const asset = await getMediaAsset(deps, id);
      res.json(asset);
    },

    updateMetadata: async (req, res) => {
      const { id } = mediaIdParamsSchema.parse(req.params);
      const body = updateMediaMetadataBodySchema.parse(req.body);
      const updated = await updateMediaMetadata(
        deps,
        id,
        body,
        getAdminAuditContext(deps, req, res),
      );
      res.json(updated);
    },

    attach: async (req, res) => {
      const { productId } = productMediaParamsSchema.parse(req.params);
      const body = attachProductMediaBodySchema.parse(req.body);
      const attached = await attachProductMedia(
        deps,
        productId,
        body,
        getAdminAuditContext(deps, req, res),
      );
      res.status(201).json(attached);
    },

    reorder: async (req, res) => {
      const { productId } = productMediaParamsSchema.parse(req.params);
      const body = reorderProductMediaBodySchema.parse(req.body);
      const list = await reorderProductMedia(
        deps,
        productId,
        body,
        getAdminAuditContext(deps, req, res),
      );
      res.json(list);
    },

    detach: async (req, res) => {
      const { productId, productMediaId } = productMediaItemParamsSchema.parse(req.params);
      await detachProductMedia(
        deps,
        productId,
        productMediaId,
        getAdminAuditContext(deps, req, res),
      );
      res.status(204).send();
    },
  };
}
