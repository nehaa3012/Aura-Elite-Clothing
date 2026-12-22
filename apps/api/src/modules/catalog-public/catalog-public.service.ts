import type {
  PublicCategoryDetail,
  PublicCategoryNode,
  PublicCollectionDto,
  PublicProductCard,
  PublicProductDetail,
  PublicProductsPage,
  PublicProductsQuery,
  SearchQuery,
  SearchResponse,
  SearchSuggestQuery,
  SearchSuggestResponse,
} from "@aura/contracts";
import type { PrismaClient } from "@aura/db";
import type { Logger } from "@aura/logger";
import type { Redis } from "@aura/queue";
import { AppError } from "../../errors/app-error.js";
import {
  findPublicCategoryBySlug,
  findPublicCollectionBySlug,
  findPublicProductBySlug,
  findRelatedPublicProducts,
  listPublicCategoryTree,
  listPublicCollections,
  listPublicProductsPage,
  searchPublicProducts,
  suggestPublicCatalog,
} from "./catalog-public.repository.js";

export interface PublicCatalogDeps {
  prisma: PrismaClient;
  redis: Redis;
  logger: Logger;
}

export function listProducts(
  deps: PublicCatalogDeps,
  query: PublicProductsQuery,
): Promise<PublicProductsPage> {
  return listPublicProductsPage(deps.prisma, query);
}

export async function getProductBySlug(
  deps: PublicCatalogDeps,
  slug: string,
): Promise<PublicProductDetail> {
  const product = await findPublicProductBySlug(deps.prisma, slug);
  if (!product) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Product not found.",
    });
  }
  return product;
}

export async function getRelatedProducts(
  deps: PublicCatalogDeps,
  slug: string,
): Promise<PublicProductCard[]> {
  const related = await findRelatedPublicProducts(deps.prisma, slug);
  if (related === null) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Product not found.",
    });
  }
  return related;
}

export function listCategories(deps: PublicCatalogDeps): Promise<PublicCategoryNode[]> {
  return listPublicCategoryTree(deps.prisma);
}

export async function getCategoryBySlug(
  deps: PublicCatalogDeps,
  slug: string,
): Promise<PublicCategoryDetail> {
  const category = await findPublicCategoryBySlug(deps.prisma, slug);
  if (!category) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Category not found.",
    });
  }
  return category;
}

export function listCollections(deps: PublicCatalogDeps): Promise<PublicCollectionDto[]> {
  return listPublicCollections(deps.prisma);
}

export async function getCollectionBySlug(
  deps: PublicCatalogDeps,
  slug: string,
): Promise<PublicCollectionDto> {
  const collection = await findPublicCollectionBySlug(deps.prisma, slug);
  if (!collection) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Collection not found.",
    });
  }
  return collection;
}

export function searchCatalog(
  deps: PublicCatalogDeps,
  query: SearchQuery,
): Promise<SearchResponse> {
  return searchPublicProducts(deps.prisma, query);
}

export function suggestCatalog(
  deps: PublicCatalogDeps,
  query: SearchSuggestQuery,
): Promise<SearchSuggestResponse> {
  return suggestPublicCatalog(deps.prisma, query);
}
