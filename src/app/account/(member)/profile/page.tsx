import { AccountPanel } from "@/components/account/AccountShell";
import { googleEnabled } from "@/lib/google";
import { requireUser } from "@/lib/users";
import { DeleteAccount, ProfileForm } from "../../AccountForms";
import { SectionTitle } from "../parts";

/** Name, phone, how they sign in, and deleting the account (issue #136). */
export default async function AccountProfile() {
  const user = await requireUser("/account/profile");
  const google = googleEnabled();
  return (
    <div className="space-y-5">
      <SectionTitle title="Profile & sign-in" />
      <ProfileForm name={user.name ?? ""} phone={user.phone ?? ""} />
      <AccountPanel title="How you sign in">
        <ul className="divide-y divide-line text-[15px]">
          <li className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <span>
              <span className="block font-semibold">Email code</span>
              <span className="block text-[14px] text-navy/65">A 6-digit code sent to {user.email}. There&apos;s no password.</span>
            </span>
            <span className="rounded-full bg-ok-soft px-2.5 py-1 text-[12.5px] font-semibold text-ok">On</span>
          </li>
          {(google || user.google) && (
            <li className="flex flex-wrap items-center justify-between gap-3 pt-4">
              <span>
                <span className="block font-semibold">Google</span>
                <span className="block text-[14px] text-navy/65">
                  {user.google ? "Connected. Continue with Google on the sign-in page." : `Sign in with the Google account for ${user.email}.`}
                </span>
              </span>
              {user.google ? (
                <span className="rounded-full bg-ok-soft px-2.5 py-1 text-[12.5px] font-semibold text-ok">Connected</span>
              ) : (
                <a href="/account/google?next=/account/profile" className="press inline-flex h-10 items-center rounded-full border border-navy/20 px-4 text-[14px] font-semibold hover:border-navy/40">
                  Connect Google
                </a>
              )}
            </li>
          )}
        </ul>
        <p className="mt-4 text-[13.5px] text-navy/65">
          Last signed in with {user.lastSignInWith === "google" ? "Google" : "an email code"}.
        </p>
      </AccountPanel>
      <DeleteAccount />
    </div>
  );
}
