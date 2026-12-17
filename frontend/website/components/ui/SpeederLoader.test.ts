import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

describe("SpeederLoader", () => {
  it("renders fullpage variant with scoped speeder classes and accessible status attributes", () => {
    const html = renderToStaticMarkup(
      createElement(SpeederLoader, {
        variant: "fullpage",
        label: "Restoring your MAX session…",
      }),
    );

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("max-speeder-stage--fullpage");
    expect(html).toContain("max-speeder-loader");
    expect(html).toContain("max-speeder-base");
    expect(html).toContain("max-speeder-face");
    expect(html).toContain("max-speeder-longfazers");
    expect(html).toContain("min-h-screen");
    expect(html).toContain("Restoring your MAX session…");
  });

  it("renders section variant centered in content without fullscreen lock", () => {
    const html = renderToStaticMarkup(
      createElement(SpeederLoader, {
        variant: "section",
        label: "Loading your tasks…",
      }),
    );

    expect(html).toContain("max-speeder-stage--section");
    expect(html).not.toContain("min-h-screen");
    expect(html).toContain("Loading your tasks…");
  });

  it("renders inline variant compactly for buttons without stretching layout", () => {
    const unlabeled = renderToStaticMarkup(
      createElement(SpeederLoader, {
        variant: "inline",
        label: "Processing request",
      }),
    );
    expect(unlabeled).toContain("max-speeder-stage--inline");
    expect(unlabeled).toContain('aria-label="Processing request"');
    expect(unlabeled).not.toContain("<p");

    const labeled = renderToStaticMarkup(
      createElement(SpeederLoader, {
        variant: "inline",
        showLabel: true,
        label: "Thinking…",
      }),
    );
    expect(labeled).toContain("max-speeder-stage--inline");
    expect(labeled).toContain("Thinking…");
  });

  it("preserves explicit theme contrast classes on light and dark surfaces", () => {
    const lightHtml = renderToStaticMarkup(
      createElement(SpeederLoader, {
        variant: "section",
        className: "text-[#171717]",
      }),
    );
    const darkHtml = renderToStaticMarkup(
      createElement(SpeederLoader, {
        variant: "fullpage",
        className: "text-[#F5F3EF]",
      }),
    );

    expect(lightHtml).toContain("text-[#171717]");
    expect(darkHtml).toContain("text-[#F5F3EF]");
  });
});

