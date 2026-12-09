import type { ReactNode } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle, Container, Logo } from "@max/ui";

import { RouteLink } from "@/app/router";

/** Shared top navigation bar for all authentication routes. */
export function AuthTopBar() {
  return (
    <header className="relative z-10 border-b border-white/[0.08] bg-[#0a0e0c]/60 backdrop-blur-md">
      <Container className="flex h-14 items-center justify-between">
        <RouteLink
          to="/"
          aria-label="MAX home"
          className="inline-flex items-center text-[#F5F3EF]"
        >
          <Logo size={26} />
        </RouteLink>
        <RouteLink
          to="/"
          className="text-sm font-medium text-[#B8B8B8] transition-colors hover:text-[#F5F3EF]"
        >
          Back to home
        </RouteLink>
      </Container>
    </header>
  );
}

export interface AuthLayoutProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Shared authentication page shell using MAX's charcoal, forest-green and
 * crimson visual identity for single-panel routes (/forgot-password, /verify-email, /app).
 */
export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#171717] text-[#F5F3EF]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_18%_20%,rgba(163,28,27,0.12),transparent_48%),radial-gradient(circle_at_82%_80%,rgba(6,17,12,0.85),transparent_58%)]"
      />

      <AuthTopBar />

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-md">
          <Card className="max-glass-panel rounded-2xl border-[#F5F3EF]/15 bg-transparent text-[#F5F3EF]">
            <CardHeader className="space-y-2 pb-5 text-center">
              <CardTitle className="text-2xl font-semibold tracking-tight text-[#F5F3EF]">
                {title}
              </CardTitle>
              <CardDescription className="text-sm text-[#B8B8B8]">{description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">{children}</CardContent>
          </Card>

          {footer && <div className="mt-6 text-center text-sm text-[#B8B8B8]">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
