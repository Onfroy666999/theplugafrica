import { AccountPanel } from "@/components/account/AccountShell";
import { LinkButton } from "@/components/ui/Button";
import { getMembership } from "@/lib/membership";
import { BENEFITS, MEMBERSHIP_USD, canJoin, describeMembership } from "@/lib/membership-plan";
import { requireUser } from "@/lib/users";
import { MembershipControls } from "../../AccountForms";
import { SectionTitle } from "../parts";

/** The concierge membership: status and controls for members, what it gives for everyone else (issue #136). */
export default async function AccountMembership() {
  const user = await requireUser("/account/membership");
  const membership = await getMembership(user.id);
  const active = membership && !canJoin(membership);
  return (
    <>
      <SectionTitle title="Concierge membership" />
      {active ? (
        <section className="rounded-panel bg-navy p-6 text-white md:p-8">
          <h2 className="font-heading text-[19px] font-bold">You&apos;re a member</h2>
          <MembershipControls status={membership.status} line={describeMembership(membership)} cancelledLine={describeMembership({ ...membership, status: "cancelled" })} />
        </section>
      ) : (
        <AccountPanel>
          <p className="text-[15px] leading-relaxed text-navy/65">
            Priority with the concierge, checks before you pay and quick tasks done for you. ${MEMBERSHIP_USD} a month, charged in cedis. Cancel any time.
          </p>
          <ul className="mt-4 space-y-2 text-[14.5px]">
            {BENEFITS.map((b) => (
              <li key={b.title}>
                <strong className="font-semibold">{b.title}.</strong> <span className="text-navy/70">{b.body}</span>
              </li>
            ))}
          </ul>
          <LinkButton href="/membership" className="mt-5">See the membership</LinkButton>
        </AccountPanel>
      )}
    </>
  );
}
