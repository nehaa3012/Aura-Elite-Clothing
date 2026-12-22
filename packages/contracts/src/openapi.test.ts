import { describe, expect, it } from "vitest";
import { createOpenApiDocument } from "./openapi.js";

describe("OpenAPI 3.1 document", () => {
  it("derives OpenAPI 3.1 response schemas from the Zod contracts", () => {
    const document = JSON.parse(JSON.stringify(createOpenApiDocument()));
    expect(document.openapi).toBe("3.1.0");
    const schema =
      document.paths["/health/ready"].get.responses["503"].content["application/json"].schema;
    expect(schema.properties.status.enum).toEqual(["ready", "degraded"]);
    expect(schema.required).toContain("checks");
    expect(schema.additionalProperties).toBe(false);
  });

  it("registers every canonical Phase 3 public and admin endpoint", () => {
    const document = JSON.parse(JSON.stringify(createOpenApiDocument()));
    const expectedOperations: Array<[string, string]> = [
      // Public catalog & search
      ["/products", "get"],
      ["/products/{slug}", "get"],
      ["/products/{slug}/related", "get"],
      ["/categories", "get"],
      ["/categories/{slug}", "get"],
      ["/collections", "get"],
      ["/collections/{slug}", "get"],
      ["/search", "get"],
      ["/search/suggest", "get"],
      // Admin catalog
      ["/admin/categories", "get"],
      ["/admin/categories", "post"],
      ["/admin/categories/{id}", "patch"],
      ["/admin/collections", "get"],
      ["/admin/collections", "post"],
      ["/admin/collections/{id}", "patch"],
      ["/admin/attributes", "get"],
      ["/admin/attributes", "post"],
      ["/admin/attributes/{id}/values", "post"],
      ["/admin/size-guides", "get"],
      ["/admin/size-guides", "post"],
      ["/admin/size-guides/{id}", "patch"],
      ["/admin/products", "get"],
      ["/admin/products", "post"],
      ["/admin/products/{id}", "get"],
      ["/admin/products/{id}", "patch"],
      ["/admin/products/{id}/variants/generate", "post"],
      ["/admin/variants/{variantId}", "patch"],
      ["/admin/products/{id}/publish", "post"],
      ["/admin/products/{id}/unpublish", "post"],
      ["/admin/products/{id}/archive", "post"],
      // Admin media
      ["/admin/media/presign", "post"],
      ["/admin/media/{id}/confirm", "post"],
      ["/admin/media/{id}", "get"],
      ["/admin/media/{id}/metadata", "patch"],
      ["/admin/media/products/{productId}/attach", "post"],
      ["/admin/media/products/{productId}/reorder", "patch"],
      ["/admin/media/products/{productId}/{productMediaId}", "delete"],
      // Admin inventory & CSV
      ["/admin/inventory/warehouses", "get"],
      ["/admin/inventory", "get"],
      ["/admin/inventory/adjustments", "post"],
      ["/admin/inventory/{levelId}/movements", "get"],
      ["/admin/attributes/{id}", "patch"],
      ["/admin/products/import-csv/presign", "post"],
      ["/admin/products/import-csv", "post"],
      ["/admin/products/import-csv/{id}", "get"],
      ["/admin/products/export-csv", "get"],
    ];

    for (const [path, method] of expectedOperations) {
      expect(
        document.paths[path]?.[method],
        `Missing ${method.toUpperCase()} ${path}`,
      ).toBeDefined();
    }

    const presignSchema =
      document.paths["/admin/media/presign"].post.requestBody.content["application/json"].schema;
    expect(presignSchema.required).toEqual(expect.arrayContaining(["productId", "role"]));
    expect(presignSchema.additionalProperties).toBe(false);

    const adjustSchema =
      document.paths["/admin/inventory/adjustments"].post.requestBody.content["application/json"]
        .schema;
    expect(adjustSchema.properties.approvedByStaffId).toBeUndefined();
    expect(adjustSchema.additionalProperties).toBe(false);

    const errorCodes =
      document.paths["/admin/products/{id}/publish"].post.responses["422"].content[
        "application/json"
      ].schema.properties.error.properties.code.enum;
    expect(errorCodes).toEqual(
      expect.arrayContaining([
        "PUBLISH_INCOMPLETE",
        "MEDIA_INVALID",
        "MEDIA_NOT_READY",
        "POSTER_REQUIRED",
      ]),
    );
  });
});
