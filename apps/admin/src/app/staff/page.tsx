"use client";

import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import type { StaffSummary } from "@aura/contracts";
import {
  Badge,
  FormMessage,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@aura/ui";
import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/page-header";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/money";

function StaffContent() {
  const [staff, setStaff] = useState<StaffSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminApi
      .listStaff()
      .then((res) => {
        if (active) setStaff(res.items);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="Security & Audit"
        title="Staff Directory"
        description="Read-only view of authorized operations accounts and TOTP MFA status."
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
            <TableHead>Email</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>MFA</TableHead>
            <TableHead>Created</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={5} className="py-10 text-center text-xs text-neutral-gray">
                Loading staff accounts…
              </TableCell>
            </TableRow>
          ) : staff.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="py-10 text-center text-xs text-neutral-gray">
                No staff accounts found.
              </TableCell>
            </TableRow>
          ) : (
            staff.map((member) => (
              <TableRow key={member.id}>
                <TableCell className="font-medium text-obsidian">{member.name}</TableCell>
                <TableCell className="font-mono text-xs text-neutral-gray">
                  {member.email}
                </TableCell>
                <TableCell>
                  <Badge tone={member.status === "ACTIVE" ? "success" : "danger"}>
                    {member.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  {member.twoFactorEnabled ? (
                    <Badge tone="gold" className="gap-1">
                      <ShieldCheck className="h-3 w-3" />
                      Enabled
                    </Badge>
                  ) : (
                    <Badge tone="warning" className="gap-1">
                      <ShieldAlert className="h-3 w-3" />
                      Pending
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-xs whitespace-nowrap text-neutral-gray tabular-nums">
                  {formatDateTime(member.createdAt)}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}

export default function StaffPage() {
  return (
    <AdminShell>
      <StaffContent />
    </AdminShell>
  );
}
