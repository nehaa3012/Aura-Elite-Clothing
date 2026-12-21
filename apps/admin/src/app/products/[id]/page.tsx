import { ProductEditorClient } from "@/components/product-editor/product-editor-client";

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductEditorClient productId={id} />;
}
