import Link from "next/link";
import { AccountPanel } from "@/components/account/AccountShell";
import { AVAILABILITY } from "@/lib/availability";
import { alertEmailOf, requestEmailOf } from "@/lib/business-emails";
import { requireOwner } from "@/lib/business-owner";
import { PageTitle } from "../parts";
import { SettingsForm } from "./SettingsForm";

/** Settings (issue #171): availability, where The Plug's emails go, and the sign-in behind the business. */
export default async function Settings() {
  const { business: b, viewer } = await requireOwner("/business/settings");
  const ownerEmail = b.owner?.email ?? "";
  return (
    <div className="space-y-5">
      <PageTitle title="Settings" sub="How customers see your availability, and where we send your emails." />
      {viewer ? (
        <AccountPanel>
          <dl className="space-y-2 text-[15px] text-navy/75">
            <div><dt className="inline font-semibold text-navy">Availability: </dt><dd className="inline">{AVAILABILITY.find((a) => a.value === b.availability)?.label ?? b.availability}</dd></div>
            <div><dt className="inline font-semibold text-navy">Customer requests go to: </dt><dd className="inline">{requestEmailOf(b) ?? "nowhere yet"}</dd></div>
            <div><dt className="inline font-semibold text-navy">Quotes, deals and fees go to: </dt><dd className="inline">{alertEmailOf(b) ?? "nowhere yet"}</dd></div>
          </dl>
        </AccountPanel>
      ) : (
        <SettingsForm
          initial={{ availability: b.availability, requestEmail: b.requestEmail ?? "", alertEmail: b.alertEmail ?? "" }}
          options={AVAILABILITY.map((a) => ({ value: a.value, label: a.label }))}
          fallbacks={{ request: b.email ?? ownerEmail, alert: ownerEmail }}
        />
      )}
      <AccountPanel title="Signing in">
        <p className="text-[15px] leading-relaxed text-navy/70">
          You sign in to your business with your personal account{ownerEmail && <> (<strong className="text-navy">{ownerEmail}</strong>)</>}, by Google or an emailed code. One person manages each business for now.{" "}
          {!viewer && (
            <Link href="/account/profile" className="font-semibold text-navy underline-offset-4 hover:underline">
              Your personal account
            </Link>
          )}
        </p>
        <p className="mt-3 text-[14px] text-navy/65">To change who manages the business, or to close your listing, email hello@theplugafrica.org.</p>
      </AccountPanel>
    </div>
  );
}
