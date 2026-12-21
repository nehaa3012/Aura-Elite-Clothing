-- CreateEnum
CREATE TYPE "size_unit" AS ENUM ('CM', 'INCH');

-- CreateEnum
CREATE TYPE "product_status" AS ENUM ('DRAFT', 'ACTIVE', 'UNPUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "attribute_display_type" AS ENUM ('TEXT', 'SWATCH', 'SIZE_BUTTON');

-- CreateEnum
CREATE TYPE "media_asset_type" AS ENUM ('IMAGE', 'VIDEO', 'GLB_MODEL', 'USDZ_MODEL', 'SEQUENCE_MANIFEST', 'TEXTURE_MAP', 'ENVIRONMENT_HDR');

-- CreateEnum
CREATE TYPE "media_lod_tier" AS ENUM ('HERO', 'STANDARD', 'MOBILE');

-- CreateEnum
CREATE TYPE "media_validation_status" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'REJECTED');

-- CreateEnum
CREATE TYPE "product_media_role" AS ENUM ('GALLERY_PRIMARY', 'GALLERY_SECONDARY', 'HOVER_ALT', 'RACK_THUMBNAIL', 'HERO_3D', 'TURNTABLE_360', 'POSTER_FALLBACK', 'LOOKBOOK_VIDEO', 'SWATCH_TEXTURE', 'FABRIC_MACRO');

-- CreateEnum
CREATE TYPE "inventory_movement_type" AS ENUM ('RECEIVE', 'RESERVE', 'RELEASE', 'COMMIT_SALE', 'SHIP', 'RETURN_RESTOCK', 'RETURN_DAMAGED', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'RTO_RESTOCK');

-- CreateEnum
CREATE TYPE "inventory_reservation_status" AS ENUM ('ACTIVE', 'COMMITTED', 'RELEASED', 'EXPIRED', 'CONSUMED');

-- CreateEnum
CREATE TYPE "stock_bucket" AS ENUM ('SELLABLE', 'DAMAGED');

-- CreateEnum
CREATE TYPE "import_job_status" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED');

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "parent_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(140) NOT NULL,
    "description" TEXT,
    "image_url" TEXT,
    "default_hsn_code" VARCHAR(10),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "seo_title" VARCHAR(160),
    "seo_description" VARCHAR(320),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collections" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(140) NOT NULL,
    "description" TEXT,
    "banner_url" TEXT,
    "starts_at" TIMESTAMPTZ(6),
    "ends_at" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "seo_title" VARCHAR(160),
    "seo_description" VARCHAR(320),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "size_guides" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "unit" "size_unit" NOT NULL DEFAULT 'INCH',
    "notes" TEXT,
    "garment_type" VARCHAR(60) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "size_guides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "size_guide_measurements" (
    "id" UUID NOT NULL,
    "size_guide_id" UUID NOT NULL,
    "size_label" VARCHAR(20) NOT NULL,
    "chest_in" DECIMAL(5,2),
    "shoulder_in" DECIMAL(5,2),
    "length_in" DECIMAL(5,2),
    "waist_in" DECIMAL(5,2),
    "hip_in" DECIMAL(5,2),
    "inseam_in" DECIMAL(5,2),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "size_guide_measurements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attributes" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "display_type" "attribute_display_type" NOT NULL,
    "is_variant_axis" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attribute_values" (
    "id" UUID NOT NULL,
    "attribute_id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "swatch_hex" CHAR(7),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "attribute_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "slug" VARCHAR(220) NOT NULL,
    "subtitle" VARCHAR(200),
    "description" TEXT NOT NULL DEFAULT '',
    "status" "product_status" NOT NULL DEFAULT 'DRAFT',
    "gender_target" VARCHAR(30),
    "fit_type" VARCHAR(50),
    "fabric_composition" VARCHAR(200),
    "gsm" INTEGER,
    "wash_care" TEXT,
    "model_measurements" VARCHAR(200),
    "generic_name" VARCHAR(120),
    "hsn_code" VARCHAR(10),
    "country_of_origin" CHAR(2) NOT NULL DEFAULT 'IN',
    "manufacturer_details" TEXT,
    "net_quantity" VARCHAR(40),
    "base_mrp_paise" BIGINT NOT NULL,
    "base_selling_price_paise" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "is_returnable" BOOLEAN NOT NULL DEFAULT true,
    "return_window_days" INTEGER,
    "size_guide_id" UUID,
    "published_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),
    "seo_title" VARCHAR(160),
    "seo_description" VARCHAR(320),
    "search_vector" tsvector,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_categories" (
    "product_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("product_id","category_id")
);

-- CreateTable
CREATE TABLE "collection_products" (
    "collection_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "collection_products_pkey" PRIMARY KEY ("collection_id","product_id")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_tags" (
    "product_id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,

    CONSTRAINT "product_tags_pkey" PRIMARY KEY ("product_id","tag_id")
);

-- CreateTable
CREATE TABLE "product_variants" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "barcode" VARCHAR(64),
    "combination_hash" CHAR(64) NOT NULL,
    "title_suffix" VARCHAR(120) NOT NULL,
    "mrp_paise" BIGINT NOT NULL,
    "selling_price_paise" BIGINT NOT NULL,
    "cost_price_paise" BIGINT,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "weight_grams" INTEGER NOT NULL,
    "length_cm" INTEGER,
    "width_cm" INTEGER,
    "height_cm" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variant_attribute_values" (
    "variant_id" UUID NOT NULL,
    "attribute_id" UUID NOT NULL,
    "attribute_value_id" UUID NOT NULL,

    CONSTRAINT "variant_attribute_values_pkey" PRIMARY KEY ("variant_id","attribute_id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "cdn_url" TEXT,
    "checksum_sha256" CHAR(64),
    "asset_version" INTEGER NOT NULL DEFAULT 1,
    "asset_type" "media_asset_type" NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "dominant_color" CHAR(7),
    "alt_text" VARCHAR(255),
    "poster_asset_id" UUID,
    "lod_tier" "media_lod_tier",
    "compression_codec" VARCHAR(32),
    "triangle_count" INTEGER,
    "texture_max_dim" INTEGER,
    "metadata_json" JSONB,
    "validation_status" "media_validation_status" NOT NULL DEFAULT 'PENDING',
    "validation_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_media" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "color_attribute_value_id" UUID,
    "variant_id" UUID,
    "media_asset_id" UUID NOT NULL,
    "role" "product_media_role" NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouses" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "state_code" CHAR(2) NOT NULL,
    "postal_code" CHAR(6) NOT NULL,
    "address_json" JSONB NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_levels" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "on_hand_sellable" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "damaged" INTEGER NOT NULL DEFAULT 0,
    "low_stock_threshold" INTEGER NOT NULL DEFAULT 5,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL,
    "inventory_level_id" UUID NOT NULL,
    "movement_type" "inventory_movement_type" NOT NULL,
    "quantity_delta" INTEGER NOT NULL,
    "reserved_delta" INTEGER NOT NULL DEFAULT 0,
    "damaged_delta" INTEGER NOT NULL DEFAULT 0,
    "reference_type" VARCHAR(40) NOT NULL,
    "reference_id" UUID NOT NULL,
    "reason" TEXT,
    "actor_staff_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_reservations" (
    "id" UUID NOT NULL,
    "inventory_level_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "order_item_id" UUID,
    "quantity" INTEGER NOT NULL,
    "status" "inventory_reservation_status" NOT NULL DEFAULT 'ACTIVE',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustments" (
    "id" UUID NOT NULL,
    "inventory_level_id" UUID NOT NULL,
    "delta" INTEGER NOT NULL,
    "bucket" "stock_bucket" NOT NULL,
    "reason_code" VARCHAR(50) NOT NULL,
    "note" TEXT,
    "approved_by_staff_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_jobs" (
    "id" UUID NOT NULL,
    "type" VARCHAR(40) NOT NULL,
    "status" "import_job_status" NOT NULL DEFAULT 'PENDING',
    "storage_key" TEXT NOT NULL,
    "original_filename" VARCHAR(255),
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "processed_rows" INTEGER NOT NULL DEFAULT 0,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "errors_json" JSONB,
    "requested_by_staff_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "categories_parent_id_sort_order_idx" ON "categories"("parent_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "collections_slug_key" ON "collections"("slug");

-- CreateIndex
CREATE INDEX "collections_is_active_starts_at_ends_at_idx" ON "collections"("is_active", "starts_at", "ends_at");

-- CreateIndex
CREATE UNIQUE INDEX "size_guides_name_key" ON "size_guides"("name");

-- CreateIndex
CREATE UNIQUE INDEX "size_guide_measurements_size_guide_id_size_label_key" ON "size_guide_measurements"("size_guide_id", "size_label");

-- CreateIndex
CREATE UNIQUE INDEX "attributes_code_key" ON "attributes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "attribute_values_attribute_id_code_key" ON "attribute_values"("attribute_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "products_slug_key" ON "products"("slug");

-- CreateIndex
CREATE INDEX "products_status_published_at_idx" ON "products"("status", "published_at" DESC);

-- CreateIndex
CREATE INDEX "product_categories_category_id_idx" ON "product_categories"("category_id");

-- CreateIndex
CREATE INDEX "collection_products_collection_id_sort_order_idx" ON "collection_products"("collection_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "tags_slug_key" ON "tags"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_sku_key" ON "product_variants"("sku");

-- CreateIndex
CREATE INDEX "product_variants_product_id_is_active_idx" ON "product_variants"("product_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_product_id_combination_hash_key" ON "product_variants"("product_id", "combination_hash");

-- CreateIndex
CREATE INDEX "variant_attribute_values_attribute_value_id_idx" ON "variant_attribute_values"("attribute_value_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_storage_key_key" ON "media_assets"("storage_key");

-- CreateIndex
CREATE INDEX "media_assets_validation_status_created_at_idx" ON "media_assets"("validation_status", "created_at");

-- CreateIndex
CREATE INDEX "media_assets_checksum_sha256_asset_type_lod_tier_idx" ON "media_assets"("checksum_sha256", "asset_type", "lod_tier");

-- CreateIndex
CREATE INDEX "product_media_product_id_sort_order_idx" ON "product_media"("product_id", "sort_order");

-- CreateIndex
CREATE INDEX "product_media_color_attribute_value_id_idx" ON "product_media"("color_attribute_value_id");

-- CreateIndex
CREATE INDEX "product_media_variant_id_idx" ON "product_media"("variant_id");

-- CreateIndex
CREATE INDEX "product_media_media_asset_id_idx" ON "product_media"("media_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_code_key" ON "warehouses"("code");

-- CreateIndex
CREATE INDEX "inventory_levels_variant_id_idx" ON "inventory_levels"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_levels_warehouse_id_variant_id_key" ON "inventory_levels"("warehouse_id", "variant_id");

-- CreateIndex
CREATE INDEX "inventory_movements_inventory_level_id_created_at_idx" ON "inventory_movements"("inventory_level_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_movements_reference_type_reference_id_idx" ON "inventory_movements"("reference_type", "reference_id");

-- CreateIndex
CREATE INDEX "inventory_reservations_order_id_idx" ON "inventory_reservations"("order_id");

-- CreateIndex
CREATE INDEX "stock_adjustments_inventory_level_id_created_at_idx" ON "stock_adjustments"("inventory_level_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "import_jobs_status_created_at_idx" ON "import_jobs"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "import_jobs_requested_by_staff_id_created_at_idx" ON "import_jobs"("requested_by_staff_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "size_guide_measurements" ADD CONSTRAINT "size_guide_measurements_size_guide_id_fkey" FOREIGN KEY ("size_guide_id") REFERENCES "size_guides"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attribute_values" ADD CONSTRAINT "attribute_values_attribute_id_fkey" FOREIGN KEY ("attribute_id") REFERENCES "attributes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_size_guide_id_fkey" FOREIGN KEY ("size_guide_id") REFERENCES "size_guides"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_products" ADD CONSTRAINT "collection_products_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_products" ADD CONSTRAINT "collection_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_tags" ADD CONSTRAINT "product_tags_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_tags" ADD CONSTRAINT "product_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_attribute_values" ADD CONSTRAINT "variant_attribute_values_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_attribute_values" ADD CONSTRAINT "variant_attribute_values_attribute_id_fkey" FOREIGN KEY ("attribute_id") REFERENCES "attributes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_attribute_values" ADD CONSTRAINT "variant_attribute_values_attribute_value_id_fkey" FOREIGN KEY ("attribute_value_id") REFERENCES "attribute_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_poster_asset_id_fkey" FOREIGN KEY ("poster_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_color_attribute_value_id_fkey" FOREIGN KEY ("color_attribute_value_id") REFERENCES "attribute_values"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_levels" ADD CONSTRAINT "inventory_levels_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_levels" ADD CONSTRAINT "inventory_levels_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_inventory_level_id_fkey" FOREIGN KEY ("inventory_level_id") REFERENCES "inventory_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_actor_staff_id_fkey" FOREIGN KEY ("actor_staff_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_inventory_level_id_fkey" FOREIGN KEY ("inventory_level_id") REFERENCES "inventory_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_inventory_level_id_fkey" FOREIGN KEY ("inventory_level_id") REFERENCES "inventory_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_approved_by_staff_id_fkey" FOREIGN KEY ("approved_by_staff_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_requested_by_staff_id_fkey" FOREIGN KEY ("requested_by_staff_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Custom DB invariants (cannot be expressed directly in Prisma schema)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE "products"
    ADD CONSTRAINT "products_price_bounds_chk"
    CHECK ("base_mrp_paise" >= "base_selling_price_paise" AND "base_selling_price_paise" >= 0);

ALTER TABLE "product_variants"
    ADD CONSTRAINT "product_variants_price_bounds_chk"
    CHECK ("mrp_paise" >= "selling_price_paise" AND "selling_price_paise" >= 0),
    ADD CONSTRAINT "product_variants_cost_price_non_neg_chk"
    CHECK ("cost_price_paise" IS NULL OR "cost_price_paise" >= 0);

ALTER TABLE "inventory_levels"
    ADD CONSTRAINT "inventory_levels_bounds_chk"
    CHECK (
        "on_hand_sellable" >= 0
        AND "reserved" >= 0
        AND "damaged" >= 0
        AND "on_hand_sellable" >= "reserved"
    );

ALTER TABLE "inventory_reservations"
    ADD CONSTRAINT "inventory_reservations_quantity_pos_chk"
    CHECK ("quantity" > 0);

ALTER TABLE "media_assets"
    ADD CONSTRAINT "media_assets_size_bytes_pos_chk"
    CHECK ("size_bytes" > 0),
    ADD CONSTRAINT "media_assets_triangle_count_non_neg_chk"
    CHECK ("triangle_count" IS NULL OR "triangle_count" >= 0);

CREATE UNIQUE INDEX "warehouses_single_default_idx"
    ON "warehouses" ("is_default")
    WHERE "is_default" = true;

CREATE UNIQUE INDEX "product_media_single_primary_idx"
    ON "product_media" ("product_id", "color_attribute_value_id", "role")
    NULLS NOT DISTINCT
    WHERE "is_primary" = true;

CREATE INDEX "inventory_reservations_active_expires_idx"
    ON "inventory_reservations" ("status", "expires_at")
    WHERE "status" = 'ACTIVE';

CREATE OR REPLACE FUNCTION products_search_vector_update()
RETURNS TRIGGER AS $$
BEGIN
    NEW."search_vector" :=
        setweight(to_tsvector('english', coalesce(NEW."title", '')), 'A') ||
        setweight(to_tsvector('english', coalesce(NEW."subtitle", '')), 'B') ||
        setweight(to_tsvector('english', coalesce(NEW."fabric_composition", '') || ' ' || coalesce(NEW."fit_type", '') || ' ' || coalesce(NEW."generic_name", '')), 'C') ||
        setweight(to_tsvector('english', coalesce(NEW."description", '')), 'D');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "products_search_vector_trg"
BEFORE INSERT OR UPDATE OF "title", "subtitle", "fabric_composition", "fit_type", "generic_name", "description" ON "products"
FOR EACH ROW
EXECUTE FUNCTION products_search_vector_update();

CREATE INDEX "products_search_vector_gin_idx"
    ON "products" USING GIN ("search_vector");

CREATE INDEX "products_title_trgm_idx"
    ON "products" USING GIN ("title" gin_trgm_ops);

CREATE OR REPLACE FUNCTION prevent_inventory_movement_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'inventory_movements is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "inventory_movements_append_only_trg"
BEFORE UPDATE OR DELETE ON "inventory_movements"
FOR EACH ROW
EXECUTE FUNCTION prevent_inventory_movement_mutation();
