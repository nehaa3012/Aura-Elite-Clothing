"use client";

import { Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { CollectionDto } from "@aura/contracts";
import {
  Badge,
  Button,
  FormMessage,
  Modal,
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
import { datetimeLocalToIso, formatDateTime, isoToDatetimeLocal } from "@/lib/money";

interface CollectionFormState {
  name: string;
  slug: string;
  description: string;
  bannerUrl: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  seoTitle: string;
  seoDescription: string;
}

const EMPTY_FORM: CollectionFormState = {
  name: "",
  slug: "",
  description: "",
  bannerUrl: "",
  startsAt: "",
  endsAt: "",
  isActive: true,
  seoTitle: "",
  seoDescription: "",
};

function CollectionsContent() {
  const [collections, setCollections] = useState<CollectionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CollectionDto | null>(null);
  const [form, setForm] = useState<CollectionFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listCollections();
      setCollections(res.items);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(col: CollectionDto) {
    setEditing(col);
    setForm({
      name: col.name,
      slug: col.slug,
      description: col.description ?? "",
      bannerUrl: col.bannerUrl ?? "",
      startsAt: isoToDatetimeLocal(col.startsAt),
      endsAt: isoToDatetimeLocal(col.endsAt),
      isActive: col.isActive,
      seoTitle: col.seoTitle ?? "",
      seoDescription: col.seoDescription ?? "",
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    const startsAtIso = form.startsAt ? datetimeLocalToIso(form.startsAt) : null;
    const endsAtIso = form.endsAt ? datetimeLocalToIso(form.endsAt) : null;
    if (startsAtIso && endsAtIso && Date.parse(endsAtIso) <= Date.parse(startsAtIso)) {
      setFormError("End date must be after start date.");
      return;
    }

    const payload = {
      name: form.name.trim(),
      ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
      description: form.description.trim() || null,
      bannerUrl: form.bannerUrl.trim() || null,
      startsAt: startsAtIso,
      endsAt: endsAtIso,
      isActive: form.isActive,
      seoTitle: form.seoTitle.trim() || null,
      seoDescription: form.seoDescription.trim() || null,
    };

    setSaving(true);
    try {
      if (editing) {
        await adminApi.updateCollection(editing.id, payload);
      } else {
        await adminApi.createCollection(payload);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Catalog Taxonomy"
        title="Collections"
        description="Curate seasonal capsules, festive edits, and time-windowed campaigns."
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            New Collection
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
            <TableHead>Starts At</TableHead>
            <TableHead>Ends At</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={6} className="py-10 text-center text-xs text-neutral-gray">
                Loading collections…
              </TableCell>
            </TableRow>
          ) : collections.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="py-10 text-center text-xs text-neutral-gray">
                No collections created yet.
              </TableCell>
            </TableRow>
          ) : (
            collections.map((col) => (
              <TableRow key={col.id}>
                <TableCell className="font-medium text-obsidian">{col.name}</TableCell>
                <TableCell className="font-mono text-xs text-neutral-gray">{col.slug}</TableCell>
                <TableCell className="text-xs whitespace-nowrap text-neutral-gray tabular-nums">
                  {formatDateTime(col.startsAt)}
                </TableCell>
                <TableCell className="text-xs whitespace-nowrap text-neutral-gray tabular-nums">
                  {formatDateTime(col.endsAt)}
                </TableCell>
                <TableCell>
                  <Badge tone={col.isActive ? "success" : "neutral"}>
                    {col.isActive ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(col)}>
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
        title={editing ? `Edit Collection: ${editing.name}` : "Create Collection"}
        size="lg"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="collection-form" size="sm" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save Changes" : "Create Collection"}
            </Button>
          </>
        }
      >
        <form id="collection-form" onSubmit={handleSubmit} className="space-y-4">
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
              hint="Optional; auto-generated if blank."
              value={form.slug}
              onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
            />
            <TextField
              label="Starts At (Optional)"
              type="datetime-local"
              value={form.startsAt}
              onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
            />
            <TextField
              label="Ends At (Optional)"
              type="datetime-local"
              value={form.endsAt}
              onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
            />
          </div>
          <TextField
            label="Banner URL (Optional)"
            type="url"
            value={form.bannerUrl}
            onChange={(e) => setForm((f) => ({ ...f, bannerUrl: e.target.value }))}
          />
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
            Active collection
          </label>
        </form>
      </Modal>
    </div>
  );
}

export default function CollectionsPage() {
  return (
    <AdminShell>
      <CollectionsContent />
    </AdminShell>
  );
}
