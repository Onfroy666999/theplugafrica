import { redirect } from "next/navigation";
import { AccountPanel } from "@/components/account/AccountShell";
import { ReviewTagList } from "@/components/market/ReviewTags";
import { businessReviews } from "@/lib/business-dashboard";
import { requireOwner } from "@/lib/business-owner";
import { reviewTagLabels } from "@/lib/review-tags";
import { dateFmt, PageTitle, Stars } from "../parts";

/** Reviews (issue #156): what customers said, once approved by The Plug's team. */
export default async function Reviews() {
  const { business: b } = await requireOwner("/business/reviews");
  if (!["in_review", "verified"].includes(b.status)) redirect("/business");
  const reviews = await businessReviews(b.id);
  return (
    <div className="space-y-5">
      <PageTitle
        title="Reviews"
        sub={b.rating ? `${b.rating.toFixed(1)} out of 5 from ${b.reviewCount} review${b.reviewCount === 1 ? "" : "s"}. Only customers with a reference from The Plug can review you.` : "Only customers with a reference from The Plug can review you."}
      />
      <AccountPanel>
        {reviews.length ? (
          <ul className="divide-y divide-line">
            {reviews.map((r) => (
              <li key={r.id} className="py-4 first:pt-0 last:pb-0">
                <Stars n={r.rating} />
                {r.tags.length > 0 && <ReviewTagList tags={reviewTagLabels(r.tags)} className="mt-2" />}
                {r.body && <p className="mt-1.5 text-[15px] leading-relaxed">&ldquo;{r.body}&rdquo;</p>}
                <p className="mt-1.5 text-[13px] text-navy/65">
                  {r.name} · {dateFmt.format(r.createdAt)} · <span className="font-mono">{r.ref}</span>
                </p>
                {r.response && <p className="mt-2 rounded-field bg-cream px-4 py-2.5 text-[14px] text-navy/75"><strong className="text-navy">The Plug replied:</strong> {r.response}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-navy/65">No reviews yet. Customers are invited to review you after they confirm a deal.</p>
        )}
      </AccountPanel>
    </div>
  );
}
