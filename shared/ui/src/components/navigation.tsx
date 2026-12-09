import type { ReactNode } from "react";

import { cn } from "@max/utilities";

export interface NavItem {
  id: string;
  label: string;
  icon?: ReactNode;
  href?: string;
  badge?: ReactNode;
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
  return (
    <aside
      className={cn(
        "flex w-64 shrink-0 flex-col border-r border-border bg-card",
        className,
      )}
    >
      {header && <div className="flex h-14 items-center px-4">{header}</div>}
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.map((item) => (
          <SidebarNavItem
            key={item.id}
            item={item}
            active={item.id === activeId}
            onSelect={onSelect}
          />
        ))}
      </nav>
      {footer && <div className="border-t border-border p-3">{footer}</div>}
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
      {item.icon && <span className="shrink-0 [&>svg]:h-4 [&>svg]:w-4">{item.icon}</span>}
      <span className="truncate">{item.label}</span>
      {item.badge && <span className="ml-auto">{item.badge}</span>}
    </>
  );

  const itemClassName = cn(
    "flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
    active
      ? "bg-accent text-accent-foreground"
      : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
  );

  return (
    <a
      href={item.href}
      aria-current={active ? "page" : undefined}
      onClick={item.href ? undefined : () => onSelect?.(item.id)}
      className={itemClassName}
    >
      {content}
    </a>
  );
}
