import {
  WORKSPACE_THEMES,
  getProfileThemePreset,
  getWorkspaceTheme,
  isProfileThemePresetId,
  isWorkspaceThemeId,
  type ProfileThemePresetSpec,
  type WorkspaceThemeId,
} from "@max/ui";
import type {
  WorkspaceDensityPreset,
  WorkspaceProfileType,
  WorkspaceRadiusPreset,
  WorkspaceThemeConfig,
  WorkspaceTypographyPreset,
} from "@max/types";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const CANONICAL_PROFILE_ORDER: readonly Exclude<WorkspaceProfileType, "blank">[] = [
  "developer",
  "entrepreneur",
  "student",
  "professional",
  "personal",
];

const RADIUS_VALUES: Record<WorkspaceRadiusPreset, string> = {
  sharp: "0.375rem",
  balanced: "0.625rem",
  rounded: "0.95rem",
};

const TYPOGRAPHY_STACKS: Record<WorkspaceTypographyPreset, string> = {
  sans: '"Inter", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  mono: 'ui-monospace, "JetBrains Mono", "Fira Code", "Cascadia Code", Menlo, Consolas, monospace',
  academic: '"Georgia", "Cambria", "Times New Roman", ui-serif, serif',
  geometric: '"Plus Jakarta Sans", "Inter", "Segoe UI", system-ui, sans-serif',
};

const DENSITY_METRICS: Record<
  WorkspaceDensityPreset,
  { pad: string; gap: string }
> = {
  compact: { pad: "0.9rem", gap: "0.75rem" },
  comfortable: { pad: "1.25rem", gap: "1rem" },
  spacious: { pad: "1.55rem", gap: "1.35rem" },
};

export function isValidHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR_RE.test(value.trim());
}

export function normalizeHex(hex: string): string {
  return hex.trim().toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  const int = Number.parseInt(clean, 16);
  return {
    r: (int >> 16) & 255,
    g: (int >> 8) & 255,
    b: int & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((channel) => channel.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;

  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const color = light - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color);
  };
  return rgbToHex(f(0), f(8), f(4));
}

export function hexToHslTriplet(hex: string): string {
  const { h, s, l } = hexToHsl(hex);
  return `${h} ${s}% ${l}%`;
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const w = Math.max(0, Math.min(1, weightB));
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(
    a.r * (1 - w) + b.r * w,
    a.g * (1 - w) + b.g * w,
    a.b * (1 - w) + b.b * w,
  );
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isLightHex(hex: string): boolean {
  return relativeLuminance(hex) > 0.45;
}

export function pickReadableForeground(
  bgHex: string,
  lightChoice = "#F8FAFC",
  darkChoice = "#0F172A",
): string {
  return contrastRatio(bgHex, lightChoice) >= contrastRatio(bgHex, darkChoice)
    ? lightChoice
    : darkChoice;
}

export function ensureAccessibleAccent(accentHex: string, bgHex: string, surfaceHex: string): string {
  let candidate = normalizeHex(accentHex);
  const bgDark = !isLightHex(bgHex);
  const { h, s, l } = hexToHsl(candidate);
  let nextL = l;
  for (let step = 0; step < 8; step++) {
    const minRatio = Math.min(contrastRatio(candidate, bgHex), contrastRatio(candidate, surfaceHex));
    if (minRatio >= 3.1) break;
    nextL = bgDark ? Math.min(82, nextL + 5) : Math.max(24, nextL - 5);
    candidate = hslToHex(h, Math.max(35, s), nextL);
  }
  return candidate;
}

export function ensureReadableText(textHex: string, bgHex: string, surfaceHex: string): string {
  const candidate = normalizeHex(textHex);
  const ratioBg = contrastRatio(candidate, bgHex);
  const ratioSurf = contrastRatio(candidate, surfaceHex);
  if (Math.min(ratioBg, ratioSurf) >= 4.5) {
    return candidate;
  }
  return pickReadableForeground(surfaceHex);
}

export function presetToThemeConfig(
  preset: ProfileThemePresetSpec,
  extra?: {
    isHybrid?: boolean;
    contributingProfiles?: WorkspaceProfileType[];
  },
): WorkspaceThemeConfig {
  return {
    themeId: preset.id,
    presetId: preset.id,
    accentColor: preset.accentColor,
    secondaryAccent: preset.secondaryAccent,
    backgroundColor: preset.backgroundColor,
    surfaceColor: preset.surfaceColor,
    textColor: preset.textColor,
    colorScheme: preset.colorScheme,
    typography: preset.typography,
    radius: preset.radius,
    density: preset.density,
    ...(extra?.isHybrid ? { isHybrid: true } : {}),
    ...(extra?.contributingProfiles && extra.contributingProfiles.length > 0
      ? { contributingProfiles: extra.contributingProfiles }
      : {}),
  };
}

/**
 * Deterministic Hybrid Profile Theme Composer:
 * - 0 non-blank profiles -> clean neutral Blank Workspace theme.
 * - 1 profile -> exact profile preset without alteration.
 * - 2+ profiles -> deterministic composition preserving contrast and multi-profile identity.
 */
export function resolveHybridProfileTheme(
  selectedProfiles: readonly WorkspaceProfileType[],
): WorkspaceThemeConfig {
  const uniqueNonBlank = Array.from(new Set(selectedProfiles)).filter(
    (p): p is Exclude<WorkspaceProfileType, "blank"> => p !== "blank",
  );

  if (uniqueNonBlank.length === 0) {
    return presetToThemeConfig(getProfileThemePreset("blank-neutral"), {
      isHybrid: false,
      contributingProfiles: ["blank"],
    });
  }

  if (uniqueNonBlank.length === 1) {
    return presetToThemeConfig(getProfileThemePreset(uniqueNonBlank[0]), {
      isHybrid: false,
      contributingProfiles: [uniqueNonBlank[0]],
    });
  }

  const ordered = [...uniqueNonBlank].sort(
    (a, b) => CANONICAL_PROFILE_ORDER.indexOf(a) - CANONICAL_PROFILE_ORDER.indexOf(b),
  );
  const presets = ordered.map((p) => getProfileThemePreset(p));

  const darkCount = presets.filter((p) => p.colorScheme === "dark").length;
  const lightCount = presets.length - darkCount;
  const colorScheme: "dark" | "light" = darkCount >= lightCount ? "dark" : "light";

  const samePolarity = presets.filter((p) => p.colorScheme === colorScheme);
  const baseLead = samePolarity[0];
  let backgroundColor = baseLead.backgroundColor;
  let surfaceColor = baseLead.surfaceColor;

  if (samePolarity.length > 1) {
    const secondaryBase = samePolarity[1];
    backgroundColor = mixHex(baseLead.backgroundColor, secondaryBase.backgroundColor, 0.35);
    surfaceColor = mixHex(baseLead.surfaceColor, secondaryBase.surfaceColor, 0.35);
  }

  // Ensure clear foreground readability and subtle accent pairing from distinct profiles.
  const rawPrimary = presets[0].accentColor;
  const rawSecondary = presets[1].accentColor;
  const accentColor = ensureAccessibleAccent(rawPrimary, backgroundColor, surfaceColor);
  const secondaryAccent = ensureAccessibleAccent(rawSecondary, backgroundColor, surfaceColor);
  const textColor = ensureReadableText(baseLead.textColor, backgroundColor, surfaceColor);

  let typography: WorkspaceTypographyPreset = "sans";
  if (ordered.includes("developer") && !ordered.includes("student")) {
    typography = "mono";
  } else if (ordered.includes("entrepreneur") && !ordered.includes("student")) {
    typography = "geometric";
  }

  const radius: WorkspaceRadiusPreset = ordered.includes("personal") && ordered.length === 2
    ? "balanced"
    : presets[0].radius;

  const density: WorkspaceDensityPreset = ordered.includes("personal")
    ? "comfortable"
    : presets[0].density;

  return {
    themeId: baseLead.id,
    presetId: `hybrid:${ordered.join("+")}`,
    accentColor,
    secondaryAccent,
    backgroundColor,
    surfaceColor,
    textColor,
    colorScheme,
    typography,
    radius,
    density,
    isHybrid: true,
    contributingProfiles: ordered,
  };
}

function prebuiltDefaultToColors(themeId: WorkspaceThemeId): {
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  accentColor: string;
  secondaryAccent: string;
  colorScheme: "dark" | "light";
  typography: WorkspaceTypographyPreset;
  radius: WorkspaceRadiusPreset;
  density: WorkspaceDensityPreset;
} {
  const def = getWorkspaceTheme(themeId);
  return {
    backgroundColor: def.swatches.background,
    surfaceColor: def.swatches.surface,
    textColor: def.colorScheme === "light" ? "#171717" : "#F5F3EF",
    accentColor: def.swatches.accent,
    secondaryAccent: def.swatches.accent,
    colorScheme: def.colorScheme,
    typography: "sans",
    radius: "balanced",
    density: "comfortable",
  };
}

export interface ResolvedThemePalette {
  presetId: string;
  themeId: string;
  colorScheme: "dark" | "light";
  backgroundColor: string;
  secondaryBackground: string;
  surfaceColor: string;
  textColor: string;
  mutedTextColor: string;
  accentColor: string;
  secondaryAccent: string;
  sidebarBackground: string;
  borderColor: string;
  typography: WorkspaceTypographyPreset;
  radius: WorkspaceRadiusPreset;
  density: WorkspaceDensityPreset;
  isPrebuilt: boolean;
}

export function resolveThemePalette(config?: WorkspaceThemeConfig | null): ResolvedThemePalette {
  const rawThemeId = config?.themeId;
  const isPrebuilt = isWorkspaceThemeId(rawThemeId) && !config?.backgroundColor && !config?.surfaceColor;

  if (isWorkspaceThemeId(rawThemeId)) {
    const base = prebuiltDefaultToColors(rawThemeId);
    const colorScheme = config?.colorScheme ?? base.colorScheme;
    const backgroundColor = isValidHexColor(config?.backgroundColor)
      ? normalizeHex(config.backgroundColor)
      : base.backgroundColor;
    const surfaceColor = isValidHexColor(config?.surfaceColor)
      ? normalizeHex(config.surfaceColor)
      : base.surfaceColor;
    const rawText = isValidHexColor(config?.textColor)
      ? normalizeHex(config.textColor)
      : colorScheme === "light"
        ? "#171717"
        : "#F5F3EF";
    const textColor = ensureReadableText(rawText, backgroundColor, surfaceColor);
    const accentColor = ensureAccessibleAccent(
      isValidHexColor(config?.accentColor) ? normalizeHex(config.accentColor) : base.accentColor,
      backgroundColor,
      surfaceColor,
    );
    const secondaryAccent = ensureAccessibleAccent(
      isValidHexColor(config?.secondaryAccent) ? normalizeHex(config.secondaryAccent) : accentColor,
      backgroundColor,
      surfaceColor,
    );
    return {
      presetId: config?.presetId || rawThemeId,
      themeId: rawThemeId,
      colorScheme,
      backgroundColor,
      secondaryBackground: mixHex(backgroundColor, surfaceColor, 0.5),
      surfaceColor,
      textColor,
      mutedTextColor: mixHex(textColor, backgroundColor, 0.38),
      accentColor,
      secondaryAccent,
      sidebarBackground:
        colorScheme === "dark"
          ? mixHex(backgroundColor, "#000000", 0.22)
          : mixHex(backgroundColor, surfaceColor, 0.65),
      borderColor:
        colorScheme === "dark"
          ? mixHex(surfaceColor, "#FFFFFF", 0.12)
          : mixHex(surfaceColor, "#0F172A", 0.14),
      typography: config?.typography ?? base.typography,
      radius: config?.radius ?? base.radius,
      density: config?.density ?? base.density,
      isPrebuilt,
    };
  }

  const profilePreset: ProfileThemePresetSpec = isProfileThemePresetId(rawThemeId)
    ? getProfileThemePreset(rawThemeId)
    : getProfileThemePreset("blank-neutral");

  const colorScheme = config?.colorScheme ?? profilePreset.colorScheme;
  const defaultSchemeMatched =
    colorScheme === profilePreset.colorScheme
      ? profilePreset
      : colorScheme === "dark"
        ? getProfileThemePreset("developer")
        : getProfileThemePreset("professional");

  const backgroundColor = isValidHexColor(config?.backgroundColor)
    ? normalizeHex(config.backgroundColor)
    : defaultSchemeMatched.backgroundColor;
  const surfaceColor = isValidHexColor(config?.surfaceColor)
    ? normalizeHex(config.surfaceColor)
    : defaultSchemeMatched.surfaceColor;
  const rawText = isValidHexColor(config?.textColor)
    ? normalizeHex(config.textColor)
    : defaultSchemeMatched.textColor;
  const textColor = ensureReadableText(rawText, backgroundColor, surfaceColor);
  const accentColor = ensureAccessibleAccent(
    isValidHexColor(config?.accentColor)
      ? normalizeHex(config.accentColor)
      : profilePreset.accentColor,
    backgroundColor,
    surfaceColor,
  );
  const secondaryAccent = ensureAccessibleAccent(
    isValidHexColor(config?.secondaryAccent)
      ? normalizeHex(config.secondaryAccent)
      : profilePreset.secondaryAccent,
    backgroundColor,
    surfaceColor,
  );

  const customPaletteUsesDefault =
    (!isValidHexColor(config?.backgroundColor) ||
      normalizeHex(config.backgroundColor) === profilePreset.backgroundColor.toUpperCase()) &&
    (!isValidHexColor(config?.surfaceColor) ||
      normalizeHex(config.surfaceColor) === profilePreset.surfaceColor.toUpperCase());

  const sidebarBackground =
    colorScheme === profilePreset.colorScheme && customPaletteUsesDefault
      ? profilePreset.sidebarBackground
      : colorScheme === "dark"
        ? mixHex(backgroundColor, "#000000", 0.2)
        : mixHex(backgroundColor, surfaceColor, 0.72);

  const borderColor =
    colorScheme === profilePreset.colorScheme && customPaletteUsesDefault
      ? profilePreset.borderColor
      : colorScheme === "dark"
        ? mixHex(surfaceColor, "#FFFFFF", 0.12)
        : mixHex(surfaceColor, "#0F172A", 0.14);

  return {
    presetId: config?.presetId || profilePreset.id,
    themeId: profilePreset.id,
    colorScheme,
    backgroundColor,
    secondaryBackground: mixHex(backgroundColor, surfaceColor, 0.45),
    surfaceColor,
    textColor,
    mutedTextColor: ensureReadableText(
      mixHex(textColor, backgroundColor, 0.34),
      backgroundColor,
      surfaceColor,
    ) === textColor
      ? mixHex(textColor, backgroundColor, 0.34)
      : mixHex(textColor, surfaceColor, 0.34),
    accentColor,
    secondaryAccent,
    sidebarBackground,
    borderColor,
    typography: config?.typography ?? profilePreset.typography,
    radius: config?.radius ?? profilePreset.radius,
    density: config?.density ?? profilePreset.density,
    isPrebuilt: false,
  };
}

/**
 * Produces CSS custom property overrides for `document.documentElement` or an inline preview container.
 * Uses Tailwind-compatible HSL triplets (`H S% L%`) for all color tokens.
 */
export function buildThemeCssVariables(
  config?: WorkspaceThemeConfig | null,
): Record<string, string> {
  const p = resolveThemePalette(config);
  const isDark = p.colorScheme === "dark";
  const primaryFg = pickReadableForeground(p.accentColor);
  const accentFg = pickReadableForeground(p.secondaryAccent);
  const sidebarFg = pickReadableForeground(p.sidebarBackground, "#F5F7FA", "#0F172A");
  const sidebarBorder = isLightHex(p.sidebarBackground)
    ? mixHex(p.sidebarBackground, "#0F172A", 0.14)
    : mixHex(p.sidebarBackground, "#FFFFFF", 0.14);
  const secondarySurface = isDark
    ? mixHex(p.surfaceColor, "#FFFFFF", 0.06)
    : mixHex(p.backgroundColor, "#0F172A", 0.06);
  const inputBg = isDark
    ? mixHex(p.backgroundColor, p.surfaceColor, 0.7)
    : p.surfaceColor;
  const density = DENSITY_METRICS[p.density];

  const vars: Record<string, string> = {
    "--radius": RADIUS_VALUES[p.radius],
    "--font-workspace": TYPOGRAPHY_STACKS[p.typography],
    "--workspace-card-pad": density.pad,
    "--workspace-grid-gap": density.gap,
    "--workspace-secondary-accent": hexToHslTriplet(p.secondaryAccent),
  };

  // For prebuilt MAX themes without explicit color overrides, let theme.css selectors govern full tokens
  // unless user customized accent/typography/radius/density or custom colors.
  const hasExplicitColorOverrides =
    !p.isPrebuilt ||
    Boolean(
      config?.backgroundColor ||
        config?.surfaceColor ||
        config?.textColor ||
        config?.secondaryAccent ||
        (config?.accentColor &&
          WORKSPACE_THEMES.find((t) => t.id === p.themeId)?.swatches.accent.toUpperCase() !==
            config.accentColor.toUpperCase()),
    );

  if (!hasExplicitColorOverrides) {
    return vars;
  }

  return {
    ...vars,
    "--background": hexToHslTriplet(p.backgroundColor),
    "--background-secondary": hexToHslTriplet(p.secondaryBackground),
    "--foreground": hexToHslTriplet(p.textColor),
    "--surface": hexToHslTriplet(p.surfaceColor),
    "--card": hexToHslTriplet(p.surfaceColor),
    "--card-foreground": hexToHslTriplet(p.textColor),
    "--popover": hexToHslTriplet(p.surfaceColor),
    "--popover-foreground": hexToHslTriplet(p.textColor),
    "--sidebar": hexToHslTriplet(p.sidebarBackground),
    "--sidebar-foreground": hexToHslTriplet(sidebarFg),
    "--sidebar-border": hexToHslTriplet(sidebarBorder),
    "--sidebar-active": hexToHslTriplet(p.accentColor),
    "--sidebar-active-foreground": hexToHslTriplet(primaryFg),
    "--primary": hexToHslTriplet(p.accentColor),
    "--primary-foreground": hexToHslTriplet(primaryFg),
    "--secondary": hexToHslTriplet(secondarySurface),
    "--secondary-foreground": hexToHslTriplet(p.textColor),
    "--muted": hexToHslTriplet(secondarySurface),
    "--muted-foreground": hexToHslTriplet(p.mutedTextColor),
    "--accent": hexToHslTriplet(p.secondaryAccent),
    "--accent-foreground": hexToHslTriplet(accentFg),
    "--border": hexToHslTriplet(p.borderColor),
    "--input": hexToHslTriplet(inputBg),
    "--ring": hexToHslTriplet(p.accentColor),
    "--chart-1": hexToHslTriplet(p.accentColor),
    "--chart-2": hexToHslTriplet(p.secondaryAccent),
    "--chart-3": hexToHslTriplet(mixHex(p.accentColor, p.textColor, 0.3)),
    "--chart-grid": hexToHslTriplet(p.borderColor),
    "--font-sans":
      p.typography === "mono" ? TYPOGRAPHY_STACKS.mono : TYPOGRAPHY_STACKS[p.typography],
  };
}

export const MANAGED_THEME_CSS_VAR_KEYS: readonly string[] = [
  "--radius",
  "--font-workspace",
  "--font-sans",
  "--workspace-card-pad",
  "--workspace-grid-gap",
  "--workspace-secondary-accent",
  "--background",
  "--background-secondary",
  "--foreground",
  "--surface",
  "--card",
  "--card-foreground",
  "--popover",
  "--popover-foreground",
  "--sidebar",
  "--sidebar-foreground",
  "--sidebar-border",
  "--sidebar-active",
  "--sidebar-active-foreground",
  "--primary",
  "--primary-foreground",
  "--secondary",
  "--secondary-foreground",
  "--muted",
  "--muted-foreground",
  "--accent",
  "--accent-foreground",
  "--border",
  "--input",
  "--ring",
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-grid",
];
