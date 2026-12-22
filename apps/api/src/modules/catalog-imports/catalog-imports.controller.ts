import type { RequestHandler } from "express";
import {
  createCsvImportBodySchema,
  entityIdParamsSchema,
  exportCsvQuerySchema,
  presignCsvImportBodySchema,
} from "@aura/contracts";
import { getAdminAuditContext } from "../admin/admin-helpers.js";
import {
  createCsvImportJob,
  getCsvImportJob,
  presignCsvImport,
  streamCatalogCsvExport,
  type CatalogImportServiceDeps,
} from "./catalog-imports.service.js";

export function createCatalogImportsController(deps: CatalogImportServiceDeps): {
  presignImport: RequestHandler;
  importCsv: RequestHandler;
  getImportJob: RequestHandler;
  exportCsv: RequestHandler;
} {
  return {
    presignImport: async (req, res) => {
      const body = presignCsvImportBodySchema.parse(req.body);
      const result = await presignCsvImport(deps, body, getAdminAuditContext(deps, req, res));
      res.status(201).json(result);
    },

    importCsv: async (req, res) => {
      const body = createCsvImportBodySchema.parse(req.body);
      const created = await createCsvImportJob(deps, body, getAdminAuditContext(deps, req, res));
      res.status(202).json(created);
    },

    getImportJob: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const job = await getCsvImportJob(deps, id);
      res.json(job);
    },

    exportCsv: async (req, res) => {
      const query = exportCsvQuerySchema.parse(req.query);
      await streamCatalogCsvExport(deps, query, res);
    },
  };
}
