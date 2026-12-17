import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { navLinks, teamBookMeta, teamMemberPages } from "@/landing-page/data/content";
import { TeamBookSection } from "@/landing-page/sections/team-book-section";

vi.mock("@/landing-page/hooks/use-reduced-motion", () => ({
  usePrefersReducedMotion: () => false,
}));

describe("MAX 2.0 Interactive 3D Team Book", () => {
  it("registers the 'Our Team' navigation link pointing to #our-team", () => {
    const teamLink = navLinks.find((link) => link.id === "our-team");
    expect(teamLink).toEqual({
      id: "our-team",
      label: "Our Team",
      href: "#our-team",
    });
  });

  it("maps every team member page to an existing portrait photograph in public/images", () => {
    expect(teamMemberPages).toHaveLength(4);
    expect(teamMemberPages.map((p) => p.name)).toEqual([
      "Shashikant",
      "Sudeep",
      "Srijan",
      "Yuvaraj",
    ]);

    for (const member of teamMemberPages) {
      expect(member.contributions).toHaveLength(4);
      const assetPath = resolve(
        process.cwd(),
        "public",
        member.photoSrc.replace(/^\/+/, ""),
      );
      expect(existsSync(assetPath)).toBe(true);
    }
  });

  it("renders closed hardcover by default with THE MINDS BEHIND MAX cover and Open Book trigger", () => {
    const html = renderToStaticMarkup(createElement(TeamBookSection));
    expect(html).toContain(teamBookMeta.title);
    expect(html).toContain(teamBookMeta.visionSubtitle);
    expect(html).toContain(teamBookMeta.coverSubtitle);
    expect(html).toContain("Hardcover Edition");
    expect(html).toContain("Open Book");
    expect(html).toContain("Cover · 4 Pages");
    expect(html).toContain("Shashikant");
    expect(html).not.toContain("Shashikant Shrishail Akkihuggi");
    expect(html).toContain("/images/shashikant.jpeg");
  });
});

