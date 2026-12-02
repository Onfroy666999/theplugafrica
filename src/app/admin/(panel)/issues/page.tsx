import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { ISSUE_STATUS, dealKindLabel, issueCategoryLabel } from "@/lib/deals";
import { formatGhs } from "@/lib/membership-plan";
import { can } from "@/lib/roles";
import { Empty, PageHeader, Panel, fmtDate } from "../ui";
import { IssueControls } from "./IssueControls";

type SP = Promise<{ show?: string }>;

/**
 * Problems customers reported about their deals (issue #144): a price that isn't what was agreed, work not delivered,
 * and so on. Only the team sees them; contact both sides and follow up. New ones first.
 */
export default async function Issues({ searchParams }: { searchParams: SP }) {
  const admin = await requireAdmin();
  const show = (await searchParams).show;
  const status = ISSUE_STATUS.some((s) => s.value === show) ? show : undefined;
  const issues = await db.dealIssue.findMany({
    where: status ? { status } : { status: { not: "resolved" } },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 200,
    include: { deal: { select: { kind: true, description: true, businessName: true, valuePesewas: true, customerPhone: true, request: { select: { ref: true } }, enquiry: { select: { ref: true } } } } },
  });
  const canEdit = can(admin.role, "edit");
  const views = [{ value: "", label: "Open" }, ...ISSUE_STATUS.map((s) => ({ value: s.value, label: s.label }))];

  return (
    <>
      <PageHeader title="Issues" sub="Problems customers reported about their deals. Only the team sees these: contact the customer and the business, then mark it resolved." />
      <nav aria-label="Show" className="mb-4 flex flex-wrap gap-2">
        {views.map((v) => (
          <Link
            key={v.value}
            href={v.value ? `/admin/issues?show=${v.value}` : "/admin/issues"}
            className={`press flex h-9 items-center rounded-full border px-4 text-[13.5px] font-medium ${(status ?? "") === v.value ? "border-navy bg-navy text-white" : "border-navy/15 bg-white text-navy hover:border-navy/35"}`}
          >
            {v.label}
          </Link>
        ))}
      </nav>
      {issues.length === 0 ? (
        <Empty title="No issues" body="When a customer reports a problem from their deal summary, it shows here and the team is emailed." />
      ) : (
        <Panel>
          <ul className="divide-y divide-navy/[0.07]">
            {issues.map((i) => (
              <li key={i.id} className="p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[15px] font-semibold text-navy">
                    {issueCategoryLabel(i.category)} <span className="font-normal text-navy/65">· {i.deal.businessName}</span>
                  </p>
                  <p className="text-[13px] text-navy/65">
                    <span className="font-mono">{i.ref}</span> · {fmtDate(i.createdAt)}
                  </p>
                </div>
                <p className="mt-2 whitespace-pre-line text-[14.5px] text-navy/80">{i.details}</p>
                <p className="mt-2 text-[13px] text-navy/65">
                  Deal: {i.deal.description} · {formatGhs(i.deal.valuePesewas)} · {dealKindLabel(i.deal.kind)} · <span className="font-mono">{i.deal.request?.ref ?? i.deal.enquiry?.ref}</span>
                </p>
                <p className="mt-1 text-[13px] text-navy/65">
                  {i.name ?? "Customer"}
                  {i.email && <> · <a href={`mailto:${i.email}`} className="hover:underline">{i.email}</a></>}
                  {i.deal.customerPhone && <> · {i.deal.customerPhone}</>}
                </p>
                <IssueControls id={i.id} status={i.status} notes={i.notes ?? ""} canEdit={canEdit} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
