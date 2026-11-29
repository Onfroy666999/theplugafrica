import { AccountPanel } from "@/components/account/AccountShell";
import { accountFees } from "@/lib/account-data";
import { requireUser } from "@/lib/users";
import { FeeList, SectionTitle } from "../parts";

/** The Plug's fees on this visitor's requests, due first (issue #136). */
export default async function AccountPayments() {
  const user = await requireUser("/account/payments");
  const fees = await accountFees(user);
  return (
    <>
      <SectionTitle
        title="Payments"
        sub="The Plug's own fees on your concierge requests. You always pay businesses directly; The Plug never holds that money."
      />
      <AccountPanel>
        {fees.length ? <FeeList fees={fees} /> : <p className="text-[15px] leading-relaxed text-navy/65">Nothing to pay. When a concierge deal is agreed, its fee shows here with a link to pay.</p>}
      </AccountPanel>
      <p className="mt-4 text-[13.5px] text-navy/65">Membership payments and receipts come from Paystack by email.</p>
    </>
  );
}
