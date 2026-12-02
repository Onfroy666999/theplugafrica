import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { businessRate, customerRate } from "@/lib/fees";
import { PageHeader, Panel } from "../../ui";
import { DealForm } from "./DealForm";

type SP = Promise<{ request?: string; enquiry?: string }>;

/**
 * Record a deal (issues #84, #144): on a concierge request (?request=), or on a direct contact (?enquiry=, a PLG code)
 * where only the business pays.
 */
export default async function NewDeal({ searchParams }: { searchParams: SP }) {
  await requireAdmin("edit");
  const sp = await searchParams;
  const businesses = (await db.business.findMany({ where: { isExample: false }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true, phone: true } })).map((b) => ({
    id: b.id,
    name: b.name,
    email: b.email ?? "",
    phone: b.phone ?? "",
  }));

  if (sp.enquiry) {
    const e = await db.enquiry.findUnique({
      where: { id: sp.enquiry },
      select: { id: true, ref: true, kind: true, name: true, phone: true, email: true, message: true, businessId: true, business: { select: { name: true } }, user: { select: { name: true, email: true, phone: true } } },
    });
    if (!e) notFound();
    const name = e.name ?? e.user?.name ?? "";
    return (
      <>
        <PageHeader
          title="Record a direct deal"
          sub={`${name || "A customer"} contacted ${e.business?.name ?? "a business"} through The Plug (${e.ref}). Only the business pays The Plug on a direct deal.`}
        />
        <Panel className="mb-5 p-5 text-[14.5px] text-navy/75">
          <p className="font-semibold text-navy">{e.kind === "request" ? "What they asked for" : "How they made contact"}</p>
          <p className="mt-1 whitespace-pre-line">{e.message ?? "They took the business's contact details."}</p>
          <Link href="/admin/enquiries" className="mt-3 inline-block text-[14px] font-semibold text-navy hover:underline">Back to enquiries</Link>
        </Panel>
        <DealForm
          request={{ kind: "direct", id: e.id, name, phone: e.phone ?? e.user?.phone ?? "", email: e.email ?? e.user?.email ?? "", member: false, businessId: e.businessId ?? "" }}
          businesses={businesses}
          rates={{ customer: 0, business: businessRate() }}
        />
      </>
    );
  }

  if (!sp.request) notFound();
  const request = await db.conciergeRequest.findUnique({ where: { id: sp.request }, select: { id: true, ref: true, name: true, phone: true, email: true, details: true, fromMember: true, businessId: true } });
  if (!request) notFound();
  return (
    <>
      <PageHeader title="Record a deal" sub={`Concierge request ${request.ref} from ${request.name}. Record it once the customer and business have agreed a price.`} />
      <Panel className="mb-5 p-5 text-[14.5px] text-navy/75">
        <p className="font-semibold text-navy">What they asked for</p>
        <p className="mt-1 whitespace-pre-line">{request.details}</p>
        <Link href="/admin/concierge" className="mt-3 inline-block text-[14px] font-semibold text-navy hover:underline">Back to concierge requests</Link>
      </Panel>
      <DealForm
        request={{ kind: "concierge", id: request.id, name: request.name, phone: request.phone, email: request.email ?? "", member: request.fromMember, businessId: request.businessId ?? "" }}
        businesses={businesses}
        rates={{ customer: customerRate(request.fromMember), business: businessRate() }}
      />
    </>
  );
}
