"use client";

import { Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { CategoryDto } from "@aura/contracts";
import {
  Badge,
  Button,
  FormMessage,
  Modal,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextField,
  Textarea,
} from "@aura/ui";
import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/page-header";
import { adminApi, getErrorMessage } from "@/lib/admin-api";

interface CategoryFormState {
  name: string;
  slug: string;
  parentId: string;
  description: string;
  imageUrl: string;
  defaultHsnCode: string;
  sortOrder: string;
  isActive: boolean;
  seoTitle: string;
  seoDescription: string;
}

const EMPTY_FORM: CategoryFormState = {
  name: "",
  slug: "",
  parentId: "",
  description: "",
  imageUrl: "",
  defaultHsnCode: "",
  sortOrder: "0",
  isActive: true,
  seoTitle: "",
  seoDescription: "",
};

function buildHierarchyRows(
  categories: CategoryDto[],
): Array<{ category: CategoryDto; depth: number }> {
  const byParent = new Map<string | null, CategoryDto[]>();
  for (const cat of categories) {
    const key = cat.parentId ?? null;
    const list = byParent.get(key) ?? [];
    list.push(cat);
    byParent.set(key, list);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }

  const ordered: Array<{ category: CategoryDto; depth: number }> = [];
  const visited = new Set<string>();

  function visit(parentId: string | null, depth: number) {
    const children = byParent.get(parentId) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      ordered.push({ category: child, depth });
      visit(child.id, depth + 1);
    }
  }

  visit(null, 0);
  // Append any orphaned nodes whose parent wasn't present in the payload
  for (const cat of categories) {
    if (!visited.has(cat.id)) {
      ordered.push({ category: cat, depth: 0 });
    }
  }
  return ordered;
}

function CategoriesContent() {
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryDto | null>(null);
  const [form, setForm] = useState<CategoryFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listCategories();
      setCategories(res.items);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => buildHierarchyRows(categories), [categories]);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(cat: CategoryDto) {
    setEditing(cat);
    setForm({
      name: cat.name,
      slug: cat.slug,
      parentId: cat.parentId ?? "",
      description: cat.description ?? "",
      imageUrl: cat.imageUrl ?? "",
      defaultHsnCode: cat.defaultHsnCode ?? "",
      sortOrder: String(cat.sortOrder),
      isActive: cat.isActive,
      seoTitle: cat.seoTitle ?? "",
      seoDescription: cat.seoDescription ?? "",
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const sortOrder = Number.parseInt(form.sortOrder, 10);
    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
      setFormError("Sort order must be a non-negative integer.");
      return;
    }

    const basePayload = {
      name: form.name.trim(),
      ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
      parentId: form.parentId || null,
      description: form.description.trim() || null,
      imageUrl: form.imageUrl.trim() || null,
      defaultHsnCode: form.defaultHsnCode.trim() || null,
      sortOrder,
      isActive: form.isActive,
      seoTitle: form.seoTitle.trim() || null,
      seoDescription: form.seoDescription.trim() || null,
    };

    setSaving(true);
    try {
      if (editing) {
        await adminApi.updateCategory(editing.id, basePayload);
      } else {
        await adminApi.createCategory(basePayload);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const parentOptions = categories
    .filter((c) => c.id !== editing?.id)
    .map((c) => ({ value: c.id, label: c.name }));

  return (
    <div>
      <PageHeader
        eyebrow="Catalog Taxonomy"
        title="Categories"
        description="Manage hierarchical navigation categories and default HSN codes."
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            New Category
          </Button>
        }
      />

      {error ? (
        <FormMessage tone="error" className="mb-4">
          {error}
        </FormMessage>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Slug</TableHead>
            <TableHead>Parent</TableHead>
            <TableHead>Default HSN</TableHead>
            <TableHead className="text-right">Order</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={7} className="py-10 text-center text-xs text-neutral-gray">
                Loading categories…
              </TableCell>
            </TableRow>
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="py-10 text-center text-xs text-neutral-gray">
                No categories yet. Create your first category to organize products.
              </TableCell>
            </TableRow>
          ) : (
            rows.map(({ category, depth }) => (
              <TableRow key={category.id}>
                <TableCell>
                  <div
                    className="flex items-center gap-2"
                    style={{ paddingLeft: `${depth * 20}px` }}
                  >
                    {depth > 0 ? <span className="text-neutral-gray">└</span> : null}
                    <span className="font-medium text-obsidian">{category.name}</span>
                  </div>
                </TableCell>
                <TableCell className="font-mono text-xs text-neutral-gray">
                  {category.slug}
                </TableCell>
                <TableCell className="text-xs text-neutral-gray">
                  {category.parentId ? (byId.get(category.parentId)?.name ?? "—") : "Root"}
                </TableCell>
                <TableCell className="font-mono text-xs tabular-nums">
                  {category.defaultHsnCode ?? "—"}
                </TableCell>
                <TableCell className="text-right text-xs tabular-nums">
                  {category.sortOrder}
                </TableCell>
                <TableCell>
                  <Badge tone={category.isActive ? "success" : "neutral"}>
                    {category.isActive ? "Active" : "Hidden"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(category)}>
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Category: ${editing.name}` : "Create Category"}
        description="Leave slug empty on create to auto-generate from name."
        size="lg"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="category-form" size="sm" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save Changes" : "Create Category"}
            </Button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSubmit} className="space-y-4">
          {formError ? <FormMessage tone="error">{formError}</FormMessage> : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              label="Name"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            <TextField
              label="Slug"
              hint="Lowercase kebab-case (optional)."
              value={form.slug}
              onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
            />
            <Select
              label="Parent Category"
              placeholder="None (root category)"
              options={parentOptions}
              value={form.parentId}
              onChange={(e) => setForm((f) => ({ ...f, parentId: e.target.value }))}
            />
            <TextField
              label="Default HSN Code"
              hint="4 to 10 digits (e.g. 620520)."
              value={form.defaultHsnCode}
              onChange={(e) => setForm((f) => ({ ...f, defaultHsnCode: e.target.value }))}
            />
            <TextField
              label="Sort Order"
              type="number"
              min={0}
              required
              value={form.sortOrder}
              onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
            />
            <TextField
              label="Image URL (Optional)"
              type="url"
              value={form.imageUrl}
              onChange={(e) => setForm((f) => ({ ...f, imageUrl: e.target.value }))}
            />
          </div>
          <Textarea
            label="Description"
            rows={3}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              label="SEO Title"
              value={form.seoTitle}
              onChange={(e) => setForm((f) => ({ ...f, seoTitle: e.target.value }))}
            />
            <TextField
              label="SEO Description"
              value={form.seoDescription}
              onChange={(e) => setForm((f) => ({ ...f, seoDescription: e.target.value }))}
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-obsidian">
            <input
              type="checkbox"
              className="h-4 w-4 accent-obsidian"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
            />
            Active (visible on storefront navigation)
          </label>
        </form>
      </Modal>
    </div>
  );
}

export default function CategoriesPage() {
  return (
    <AdminShell>
      <CategoriesContent />
    </AdminShell>
  );
}
