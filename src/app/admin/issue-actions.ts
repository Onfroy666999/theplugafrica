"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { ISSUE_STATUS } from "@/lib/deals";

// Admin › Inbox › Issues (issue #144): problems customers reported about deals. Private to the team.

type Result = { ok: true } | { ok: false; error: string };

export async function updateIssue(id: string, patch: { status?: string; notes?: string }): Promise<Result> {
  const admin = await requireAdmin("edit");
  const issue = await db.dealIssue.findUnique({ where: { id: String(id) }, select: { id: true, ref: true, status: true } });
  if (!issue) return { ok: false, error: "This issue no longer exists." };
  if (patch.status !== undefined) {
    const s = ISSUE_STATUS.find((x) => x.value === patch.status);
    if (!s) return { ok: false, error: "Unknown status." };
    if (s.value !== issue.status) {
      await db.dealIssue.update({ where: { id: issue.id }, data: { status: s.value } });
      await audit(admin, "issue.status", `Issue ${issue.ref}: ${s.label}`, { type: "issue", id: issue.id });
    }
  }
  if (patch.notes !== undefined) {
    await db.dealIssue.update({ where: { id: issue.id }, data: { notes: String(patch.notes).trim().slice(0, 4000) || null } });
    await audit(admin, "issue.notes", `Updated the notes on issue ${issue.ref}`, { type: "issue", id: issue.id });
  }
  revalidatePath("/admin/issues");
  return { ok: true };
}
