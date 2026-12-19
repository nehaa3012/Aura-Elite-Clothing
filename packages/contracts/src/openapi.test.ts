import { expect, it } from "vitest";
import { createOpenApiDocument } from "./openapi.js";

it("derives OpenAPI 3.1 response schemas from the Zod contracts", () => {
  const document = JSON.parse(JSON.stringify(createOpenApiDocument()));
  expect(document.openapi).toBe("3.1.0");
  const schema =
    document.paths["/health/ready"].get.responses["503"].content["application/json"].schema;
  expect(schema.properties.status.enum).toEqual(["ready", "degraded"]);
  expect(schema.required).toContain("checks");
  expect(schema.additionalProperties).toBe(false);
});
