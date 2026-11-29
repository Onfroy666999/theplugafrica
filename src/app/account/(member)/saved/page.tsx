import { AccountPanel } from "@/components/account/AccountShell";
import { ListingCard } from "@/components/market/ListingCard";
import { LinkButton } from "@/components/ui/Button";
import { accountSaved } from "@/lib/account-data";
import { requireUser } from "@/lib/users";
import { SectionTitle } from "../parts";

/** Businesses saved with the heart (issue #136). */
export default async function AccountSaved() {
  const user = await requireUser("/account/saved");
  const saved = await accountSaved(user);
  return (
    <>
      <SectionTitle title="Saved businesses" sub="Your shortlist. Tap the heart on a business to add or remove it." />
      <AccountPanel>
        {saved.length === 0 ? (
          <div>
            <p className="text-[15px] leading-relaxed text-navy/65">Nothing saved yet. Tap the heart on any business to keep it here.</p>
            <LinkButton href="/explore" size="sm" className="mt-4">Explore businesses</LinkButton>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
            {saved.map((l) => (
              <ListingCard key={l.slug} l={l} sizes="(min-width:1280px) 22vw, (min-width:640px) 45vw, 90vw" />
            ))}
          </div>
        )}
      </AccountPanel>
    </>
  );
}
