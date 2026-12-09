import { Container, Logo } from "@max/ui";

import { navLinks, siteConfig } from "@/landing-page/data/content";
import type { FooterColumn as FooterColumnData, NavLink } from "@/landing-page/types/landing";

function FooterColumn({ title, links }: FooterColumnData) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <ul className="flex flex-col gap-2">
        {links.map((link) => (
          <li key={link.id}>
            <a
              href={link.href}
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Public-site footer: branding, product navigation and optional external links. */
export function SiteFooter() {
  const year = new Date().getFullYear();

  const productLinks: NavLink[] = [
    ...navLinks,
    { id: "showcase", label: "Product tour", href: "#showcase" },
  ];

  const columns: FooterColumnData[] = [{ title: "Product", links: productLinks }];
  if (siteConfig.docsUrl || siteConfig.githubUrl) {
    const resourceLinks: NavLink[] = [];
    if (siteConfig.docsUrl) {
      resourceLinks.push({ id: "docs", label: "Documentation", href: siteConfig.docsUrl });
    }
    if (siteConfig.githubUrl) {
      resourceLinks.push({ id: "github", label: "GitHub", href: siteConfig.githubUrl });
    }
    columns.push({ title: "Resources", links: resourceLinks });
  }

  return (
    <footer className="border-t border-white/[0.08] bg-[#06110C]/75 backdrop-blur-xl">
      <Container className="py-14">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="flex flex-col gap-4 md:col-span-2">
            <a href="#hero" aria-label={`${siteConfig.name} home`} className="w-fit text-[#F5F3EF]">
              <Logo size={28} />
            </a>
            <p className="max-w-sm text-sm leading-relaxed text-[#D0D0D0]">
              Local-first, AI-assisted productivity — your goals, habits, tasks and focus
              intelligence in one calm environment.
            </p>
          </div>
          {columns.map((column) => (
            <FooterColumn key={column.title} title={column.title} links={column.links} />
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-white/[0.08] pt-6 text-xs text-[#D0D0D0]/80 sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {year} {siteConfig.name}. All rights reserved.
          </span>
          <div className="flex items-center gap-5">
            <a href="#privacy" className="transition-colors hover:text-foreground">
              Privacy
            </a>
            {siteConfig.docsUrl && (
              <a href={siteConfig.docsUrl} className="transition-colors hover:text-foreground">
                Documentation
              </a>
            )}
            {siteConfig.githubUrl && (
              <a href={siteConfig.githubUrl} className="transition-colors hover:text-foreground">
                GitHub
              </a>
            )}
          </div>
        </div>
      </Container>
    </footer>
  );
}
