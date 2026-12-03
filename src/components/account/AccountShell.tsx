// The signed-in area's frame (issue #136, layout E; a full-height sidebar since #171): on desktop a sidebar flush
// with the left edge, sticky under the site header, holding the person and the menu; the section fills the rest of
// the screen. On phones the menu is a swipeable row of tabs under a compact person line. Customers and businesses
// both use it, each with their own menu.
import { AccountNav, type AccountNavItem } from "./AccountNav";

export type { AccountNavItem };

export function AccountShell({ person, nav, footer, children }: { person: { name: string; sub: string }; nav: AccountNavItem[]; footer?: React.ReactNode; children: React.ReactNode }) {
  const initials = person.name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
  return (
    <div className="bg-cream lg:flex">
      <aside className="border-b border-line bg-white lg:sticky lg:top-[72px] lg:flex lg:h-[calc(100dvh-72px)] lg:w-[272px] lg:shrink-0 lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center gap-3 px-5 pt-4 pb-2 lg:border-b lg:border-line lg:px-5 lg:py-5">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy text-[14px] font-semibold text-white lg:h-11 lg:w-11">
            {initials}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">{person.name}</span>
            <span className="block truncate text-[13px] text-navy/65">{person.sub}</span>
          </span>
        </div>
        <AccountNav items={nav} />
        {footer && <div className="hidden border-t border-line p-4 lg:mt-auto lg:block">{footer}</div>}
      </aside>
      <main className="min-w-0 flex-1 px-5 pt-6 pb-16 md:px-8 lg:px-10 lg:pt-8">
        <div className="mx-auto max-w-[1180px]">{children}</div>
        {footer && <div className="mt-10 lg:hidden">{footer}</div>}
      </main>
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
