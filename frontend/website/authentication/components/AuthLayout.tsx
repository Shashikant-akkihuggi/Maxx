import type { ReactNode } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle, Container, Logo } from "@max/ui";

import { RouteLink } from "@/app/router";

export interface AuthLayoutProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Shared authentication page shell using MAX's charcoal, forest-green and
 * crimson visual identity without duplicating layout boilerplate across routes.
 */
export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#06110C] text-[#F5F3EF]">
      {/* Subtle forest-emerald and restrained crimson atmospheric backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(85%_55%_at_78%_8%,rgba(22,104,66,0.22)_0%,transparent_65%),radial-gradient(90%_55%_at_18%_90%,rgba(163,28,27,0.14)_0%,rgba(6,17,12,0.92)_62%,#171717_100%)]"
      />

      <header className="relative z-10 border-b border-white/[0.08] bg-[#0a0e0c]/55 backdrop-blur-md">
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
            className="text-sm font-medium text-[#D0D0D0] transition-colors hover:text-[#F5F3EF]"
          >
            Back to home
          </RouteLink>
        </Container>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-md">
          <Card className="max-glass-panel rounded-2xl border-[#2A8A5C]/25 bg-transparent text-[#F5F3EF]">
            <CardHeader className="space-y-2 pb-5 text-center">
              <CardTitle className="text-2xl font-semibold tracking-tight text-[#F5F3EF]">
                {title}
              </CardTitle>
              <CardDescription className="text-sm text-[#D0D0D0]">{description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">{children}</CardContent>
          </Card>

          {footer && <div className="mt-6 text-center text-sm text-[#D0D0D0]">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

