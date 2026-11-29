import Link from "next/link";
import { AccountPanel } from "@/components/account/AccountShell";
import { ListingCard } from "@/components/market/ListingCard";
import { LinkButton } from "@/components/ui/Button";
import { accountFees, accountRequests, accountSaved } from "@/lib/account-data";
import { payUrl } from "@/lib/fee-server";
import { formatGhs } from "@/lib/membership-plan";
import { requireUser } from "@/lib/users";
import { NoRequests, RequestList, SectionTitle } from "./parts";

/** Account overview (issue #136, layout E): anything to pay, recent requests, saved businesses. */
export default async function AccountOverview() {
  const user = await requireUser("/account");
  const [requests, fees, saved] = await Promise.all([accountRequests(user, 5), accountFees(user, 10), accountSaved(user)]);
  const due = fees.filter((f) => f.status === "due");

  return (
    <div className="space-y-5">
      <SectionTitle
        title={user.name ? `Hello, ${user.name.split(" ")[0]}` : "Hello"}
        sub={`${user.email} · with The Plug since ${new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "Africa/Accra" }).format(user.createdAt)}`}
      />

      {due.map((f) => (
        <section key={f.ref} className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-ember/30 bg-white p-5 md:p-6">
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold tracking-[0.08em] text-ember uppercase">Fee to pay</p>
            <p className="mt-1 text-[17px] font-semibold">
              {formatGhs(f.amountPesewas)} concierge fee · {f.deal.description}
            </p>
            <p className="mt-0.5 text-[14px] text-navy/65">
              <span className="font-mono">{f.ref}</span> · card or mobile money through Paystack
            </p>
          </div>
          <LinkButton href={payUrl(f.token)}>Pay {formatGhs(f.amountPesewas)}</LinkButton>
        </section>
      ))}

      <AccountPanel title="Recent requests" action={requests.length > 0 && <Link href="/account/requests" className="text-[14px] font-semibold hover:underline">See all</Link>}>
        {requests.length ? <RequestList rows={requests} /> : <NoRequests email={user.email} />}
      </AccountPanel>

      <AccountPanel title="Saved businesses" action={saved.length > 3 && <Link href="/account/saved" className="text-[14px] font-semibold hover:underline">See all</Link>}>
        {saved.length === 0 ? (
          <p className="text-[15px] leading-relaxed text-navy/65">Tap the heart on any business to keep it here.</p>
        ) : (
          <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
            {saved.slice(0, 3).map((l) => (
              <ListingCard key={l.slug} l={l} sizes="(min-width:1280px) 22vw, (min-width:640px) 45vw, 90vw" />
            ))}
          </div>
        )}
      </AccountPanel>
    </div>
  );
}
