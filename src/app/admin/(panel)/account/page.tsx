import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { roleLabel } from "@/lib/roles";
import { PageHeader, Panel, fmtDate } from "../ui";
import { NameForm, PasswordForm } from "./AccountForms";
import { TwoStep } from "./TwoStep";

/** My account (issue #67): your name and password, and two-step sign-in (issue #201). */
export default async function Account() {
  const me = await requireAdmin();
  const two = await db.admin.findUnique({ where: { id: me.id }, select: { totpEnabledAt: true, recoveryCodes: true } });
  return (
    <>
      <PageHeader title="My account" sub={`${me.email} · ${roleLabel(me.role)}. Ask an owner to change your email or role.`} />
      <div className="grid max-w-3xl gap-6">
        <Panel className="p-5 md:p-7">
          <h2 className="font-heading text-[18px] font-bold text-navy">Your name</h2>
          <p className="mt-1 mb-5 text-[14px] text-navy/65">Shown in the activity log and to the rest of the team.</p>
          <NameForm name={me.name} />
        </Panel>
        <Panel className="p-5 md:p-7">
          <h2 className="font-heading text-[18px] font-bold text-navy">Password</h2>
          <p className="mt-1 mb-5 text-[14px] text-navy/65">Changing it signs you out on every other device. Forgotten it? Ask an owner for a password link.</p>
          <PasswordForm email={me.email} />
        </Panel>
        <Panel className="p-5 md:p-7">
          <h2 className="font-heading text-[18px] font-bold text-navy">Two-step sign-in</h2>
          <p className="mt-1 mb-5 text-[14px] text-navy/65">
            After your password, sign-in asks for a 6-digit code from an authenticator app on your phone. Someone who learns your password still can&apos;t get in.
          </p>
          <TwoStep on={!!two?.totpEnabledAt} since={two?.totpEnabledAt ? fmtDate(two.totpEnabledAt) : null} codesLeft={two?.recoveryCodes.length ?? 0} />
        </Panel>
      </div>
    </>
  );
}
