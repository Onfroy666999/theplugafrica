// The signed-in area's frame (issue #136, layout E): a person card and a side menu on the left, the section on the
// right. Customers use it now; the business dashboard will use the same frame with its own sections.
import { AccountNav, type AccountNavItem } from "./AccountNav";

export type { AccountNavItem };

export function AccountShell({ person, nav, footer, children }: { person: { name: string; sub: string }; nav: AccountNavItem[]; footer?: React.ReactNode; children: React.ReactNode }) {
  const initials = person.name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
  return (
    <div className="bg-cream">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-5 py-6 md:px-8 lg:flex-row lg:gap-8 lg:py-8">
        <aside className="flex shrink-0 flex-col gap-4 lg:w-[260px]">
          <div className="flex items-center gap-3.5 rounded-panel border border-line bg-white p-5">
            <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-navy text-[15px] font-semibold text-white">{initials}</span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{person.name}</span>
              <span className="block truncate text-[13px] text-navy/65">{person.sub}</span>
            </span>
          </div>
          <AccountNav items={nav} />
          {footer}
        </aside>
        <main className="min-w-0 flex-1 pb-12">{children}</main>
      </div>
    </div>
  );
}

/** A white card section inside the frame. */
export function AccountPanel({ title, action, children, className = "" }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-panel border border-line bg-white p-5 md:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="font-heading text-[19px] font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
