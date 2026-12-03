// Where The Plug emails a business (issue #171, Settings). Safe for any module.

/** The Plug's emails about quotes, deals to confirm and fees: the address set in Settings, else the owner's sign-in. */
export const alertEmailOf = (b: { alertEmail: string | null; owner: { email: string } | null }) => b.alertEmail ?? b.owner?.email ?? null;

/** Customer requests: the address set in Settings, else the public business email, else the owner's sign-in. */
export const requestEmailOf = (b: { requestEmail: string | null; email: string | null; owner: { email: string } | null }) => b.requestEmail ?? b.email ?? b.owner?.email ?? null;
