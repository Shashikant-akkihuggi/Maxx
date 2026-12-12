import type { ReactNode } from "react";

import { cn } from "@max/utilities";

export interface NavItem {
  id: string;
  label: string;
  icon?: ReactNode;
  href?: string;
  badge?: ReactNode;
  group?: string;
}

export interface NavbarProps {
  /** Brand slot, typically `<Logo />`. */
  brand?: ReactNode;
  /** Primary navigation (e.g. `NavbarLink` elements). */
  children?: ReactNode;
  /** Right-aligned actions (buttons, account menu). */
  actions?: ReactNode;
  className?: string;
}

/** Top navigation bar shared by the website and the workspace shell. */
export function Navbar({ brand, children, actions, className }: NavbarProps) {
  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full border-b border-border bg-background/80 backdrop-blur",
        className,
      )}
    >
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-8">
        {brand}
        <nav className="hidden items-center gap-1 md:flex">{children}</nav>
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </div>
    </header>
  );
}

export interface NavbarLinkProps {
  href?: string;
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
}

/** Text link for use inside `Navbar`. */
export function NavbarLink({ href, active = false, onClick, children, className }: NavbarLinkProps) {
  return (
    <a
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-md px-3 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-accent text-accent-foreground"
          : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
        className,
      )}
    >
      {children}
    </a>
  );
}

export interface SidebarNavProps {
  items: NavItem[];
  activeId?: string;
  onSelect?: (id: string) => void;
  header?: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/** Vertical navigation rail for the desktop productivity workspace. */
export function SidebarNav({
  items,
  activeId,
  onSelect,
  header,
  footer,
  className,
}: SidebarNavProps) {
  const sections: Array<{ group?: string; items: NavItem[] }> = [];
  for (const item of items) {
    const last = sections[sections.length - 1];
    if (last && last.group === item.group) {
      last.items.push(item);
    } else {
      sections.push({ group: item.group, items: [item] });
    }
  }

  return (
    <aside
      className={cn(
        "flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
        className,
      )}
    >
      {header && (
        <div className="flex min-h-12 shrink-0 items-center border-b border-sidebar-border px-4 py-2.5">
          {header}
        </div>
      )}
      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
        {sections.map((section, index) => (
          <div key={section.group ?? `section-${index}`} className="space-y-0.5">
            {section.group && (
              <div className="px-2.5 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/75">
                {section.group}
              </div>
            )}
            {section.items.map((item) => (
              <SidebarNavItem
                key={item.id}
                item={item}
                active={item.id === activeId}
                onSelect={onSelect}
              />
            ))}
          </div>
        ))}
      </nav>
      {footer && <div className="border-t border-sidebar-border p-3">{footer}</div>}
    </aside>
  );
}

interface SidebarNavItemProps {
  item: NavItem;
  active: boolean;
  onSelect?: (id: string) => void;
}

function SidebarNavItem({ item, active, onSelect }: SidebarNavItemProps) {
  const content = (
    <>
      {active && (
        <span
          aria-hidden="true"
          className="absolute inset-y-1.5 left-0 w-[2.5px] rounded-full bg-primary"
        />
      )}
      {item.icon && (
        <span
          className={cn(
            "shrink-0 transition-colors [&>svg]:h-[15px] [&>svg]:w-[15px]",
            active ? "text-primary" : "text-sidebar-foreground/80 group-hover:text-foreground",
          )}
        >
          {item.icon}
        </span>
      )}
      <span className="truncate">{item.label}</span>
      {item.badge && <span className="ml-auto">{item.badge}</span>}
    </>
  );

  const itemClassName = cn(
    "group relative flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active
      ? "bg-sidebar-active text-sidebar-active-foreground"
      : "text-sidebar-foreground hover:bg-sidebar-active/55 hover:text-foreground",
  );

  return (
    <a
      href={item.href}
      aria-current={active ? "page" : undefined}
      onClick={(event) => {
        if (onSelect) {
          if (!item.href) event.preventDefault();
          else event.preventDefault();
          onSelect(item.id);
        }
      }}
      className={itemClassName}
    >
      {content}
    </a>
  );
}
