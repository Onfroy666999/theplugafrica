import { AccountPanel } from "@/components/account/AccountShell";
import { accountRequests } from "@/lib/account-data";
import { requireUser } from "@/lib/users";
import { NoRequests, RequestList, SectionTitle } from "../parts";

/** Every request with its reference and progress (issue #136). */
export default async function AccountRequests() {
  const user = await requireUser("/account/requests");
  const rows = await accountRequests(user);
  return (
    <>
      <SectionTitle title="Requests" sub="Concierge requests, requests to businesses and contact details you've received, with their reference codes." />
      <AccountPanel>{rows.length ? <RequestList rows={rows} /> : <NoRequests email={user.email} />}</AccountPanel>
    </>
  );
}
