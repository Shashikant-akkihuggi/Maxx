/**
 * Shared domain types used across frontend, backend and AI engine.
 * Communication shapes live in @max/contracts.
 */

export type WorkspaceKind = "prebuilt" | "custom";

export type WorkspaceProfileType =
  | "student"
  | "professional"
  | "developer"
  | "entrepreneur"
  | "personal"
  | "blank";

export type WorkspaceSetupMode = "manual" | "auto";

export type WorkspaceStatus = "active" | "archived";

export type WorkspaceLayoutMode = "standard" | "compact" | "focus";

export type WorkspaceWidgetSize = "sm" | "md" | "lg";

export interface WorkspaceWidgetPlacement {
  id: string;
  size: WorkspaceWidgetSize;
  order: number;
  sectionId?: string;
}

export type WorkspaceTypographyPreset = "sans" | "mono" | "academic" | "geometric";

export type WorkspaceRadiusPreset = "sharp" | "balanced" | "rounded";

export type WorkspaceDensityPreset = "compact" | "comfortable" | "spacious";

export interface WorkspaceThemeConfig {
  themeId: string;
  presetId?: string;
  accentColor?: string;
  secondaryAccent?: string;
  backgroundColor?: string;
  surfaceColor?: string;
  textColor?: string;
  colorScheme?: "dark" | "light";
  typography?: WorkspaceTypographyPreset;
  radius?: WorkspaceRadiusPreset;
  density?: WorkspaceDensityPreset;
  isHybrid?: boolean;
  contributingProfiles?: WorkspaceProfileType[];
}

export interface WorkspaceSidebarConfig {
  showGroups: boolean;
  compact: boolean;
  pinnedModuleIds: string[];
}

export interface WorkspacePageConfig {
  id: string;
  title: string;
  layout: WorkspaceLayoutMode;
  widgetIds: string[];
}

export interface WorkspaceSectionConfig {
  id: string;
  title: string;
  order: number;
  collapsed?: boolean;
}

export interface WorkspaceAutomationConfig {
  aiAssistance: boolean;
  smartReminders: boolean;
  taskSuggestions: boolean;
  automaticPlanning: boolean;
  productivitySummaries: boolean;
}

export interface WorkspaceModuleAssignment {
  moduleId: string;
  enabled: boolean;
  displayOrder: number;
  contributedBy: WorkspaceProfileType[];
  customCategory?: string;
}

export interface WorkspaceIntegrationsConfig {
  githubUsername?: string;
  githubRepo?: string;
}

export interface Workspace {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  icon?: string;
  kind: WorkspaceKind;
  selectedProfiles?: WorkspaceProfileType[];
  setupMode?: WorkspaceSetupMode;
  status?: WorkspaceStatus;
  isDefault?: boolean;
  enabledModules?: string[];
  moduleConfigs?: WorkspaceModuleAssignment[];
  dashboardWidgets?: string[];
  widgetConfig?: WorkspaceWidgetPlacement[];
  customSections?: WorkspaceSectionConfig[];
  customCategories?: string[];
  layout?: WorkspaceLayoutMode;
  themeConfig?: WorkspaceThemeConfig;
  sidebarConfig?: WorkspaceSidebarConfig;
  automationConfig?: WorkspaceAutomationConfig;
  integrations?: WorkspaceIntegrationsConfig;
  pages?: WorkspacePageConfig[];
  setupCompleted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OnboardingState {
  onboardingCompleted: boolean;
  selectedWorkspaceType: WorkspaceKind | null;
  activeWorkspaceId: string | null;
  completedAt: string | null;
}

export type TaskStatus = "todo" | "in_progress" | "completed";

export type TaskPriority = "low" | "medium" | "high" | "urgent";

export type GoalStatus = "not_started" | "in_progress" | "completed" | "paused";

export type GoalPriority = "low" | "medium" | "high" | "urgent";

export type GoalProgressMode = "manual" | "tasks" | "milestones";

export type HabitFrequency = "daily" | "weekdays" | "custom";

export type HabitStatus = "active" | "archived";

export type FocusMode = "focus" | "short_break" | "long_break";

export type FocusSessionStatus = "running" | "paused" | "completed" | "cancelled";

export type CalendarViewMode = "month" | "week" | "day";

/**
 * Premium entitlement — a **user-level** capability tied to the Firebase UID,
 * never to a workspace. Canonical record: `users/{uid}/subscription/current`.
 * See ARCHITECTURE.md §11.
 */
export type SubscriptionPlan = "free" | "premium";

export type SubscriptionStatus = "pending" | "active" | "expired" | "refunded" | "revoked";

export type SubscriptionPurchaseType = "one_time";

export type SubscriptionProvider = "direct_upi" | "youpi_pg";

/**
 * One-time Premium amount, expressed in the currency's **minor unit** (paise).
 * `10000` paise = ₹100. The backend payment amount stays in paise; only the
 * presentation layer converts to major units (rupees) before formatting.
 */
export const PREMIUM_PRICE_AMOUNT = 10000;
export const PREMIUM_PRICE_CURRENCY = "INR";
export const PREMIUM_PROVIDER: SubscriptionProvider = "direct_upi";
export const PREMIUM_PURCHASE_TYPE: SubscriptionPurchaseType = "one_time";

/** Minor units per major unit for the Premium currency (100 paise = ₹1). */
export const PREMIUM_CURRENCY_MINOR_UNITS = 100;

/** Convert a Premium amount from minor units (paise) to major units (rupees). */
export function paiseToRupees(amountInPaise: number): number {
  return amountInPaise / PREMIUM_CURRENCY_MINOR_UNITS;
}

/** True when `amountInPaise` is a valid positive whole number of paise. */
export function isValidPremiumAmount(amountInPaise: number): boolean {
  return Number.isInteger(amountInPaise) && amountInPaise > 0;
}

/** Throw when a Premium amount is not a positive whole number of paise. */
export function assertValidPremiumAmount(amountInPaise: number): void {
  if (!isValidPremiumAmount(amountInPaise)) {
    throw new RangeError(
      `Invalid Premium amount (expected a positive whole number of paise): ${amountInPaise}`,
    );
  }
}

/**
 * Canonical, workspace-independent Premium entitlement for an authenticated user.
 * Mirrored by Pydantic models in `backend` (see ARCHITECTURE.md §4).
 */
export interface UserSubscription {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  purchaseType: SubscriptionPurchaseType;
  amount: number;
  currency: string;
  provider: SubscriptionProvider;
  orderId: string | null;
  transactionReference: string | null;
  activatedAt: string | null;
  updatedAt: string | null;
}

/** Baseline entitlement used when a user has never purchased Premium. */
export const FREE_SUBSCRIPTION: UserSubscription = {
  plan: "free",
  status: "expired",
  purchaseType: PREMIUM_PURCHASE_TYPE,
  amount: PREMIUM_PRICE_AMOUNT,
  currency: PREMIUM_PRICE_CURRENCY,
  provider: PREMIUM_PROVIDER,
  orderId: null,
  transactionReference: null,
  activatedAt: null,
  updatedAt: null,
};

/** True only for a paid entitlement that is currently active. */
export function isPremiumActive(subscription: UserSubscription | null | undefined): boolean {
  return subscription?.plan === "premium" && subscription?.status === "active";
}
