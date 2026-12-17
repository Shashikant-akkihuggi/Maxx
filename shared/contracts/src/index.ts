import type { UserSubscription, Workspace } from "@max/types";

/**
 * Contracts that define the boundaries between frontend, backend and AI engine.
 * These shapes are frozen before parallel development (ARCHITECTURE.md §7.2).
 */

/** Sync envelope for every synced record. */
export interface RecordEnvelope {
  id: string;
  workspaceId: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** Authenticated session (frontend <-> backend). */
export interface AuthSession {
  userId: string;
  email: string | null;
  activeWorkspace: Workspace | null;
}

/** AI coach request/response (desktop <-> ai-engine). */
export interface AiCoachRequest {
  workspaceId: string;
  prompt: string;
}

export interface AiCoachResponse {
  text: string;
  model: string;
}

/** Local AI model runtime availability probe (frontend <-> backend <-> ai-engine). */
export interface AiCoachModelStatus {
  available: boolean;
  ollamaBaseUrl: string;
  configuredModel: string;
  installedModels: string[];
  modelPresent: boolean;
  reason: string | null;
}

export interface AiCoachObservedSummary {
  todayIso: string;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  dueTodayTasks: number;
  overdueTasks: number;
  overdueTaskTitles: string[];
  dueTodayTaskTitles: string[];
  activeGoals: number;
  completedGoals: number;
  goalSummaries: Array<{
    title: string;
    status: string;
    progressPercent: number;
    targetDate: string | null;
  }>;
  activeHabits: number;
  habitConsistencyPercent: number;
  topHabitStreak: number;
  completedFocusSessions: number;
  totalFocusMinutes: number;
  dailyFocusMinutes: number;
  weeklyFocusMinutes: number;
  observedPatterns: string[];
}

export type AiCoachIntent =
  | "general_conversation"
  | "identity_question"
  | "max_product_question"
  | "workspace_data_question"
  | "productivity_recommendation"
  | "task_action"
  | "goal_action"
  | "habit_action"
  | "calendar_action"
  | "navigation_action"
  | "focus_question"
  | "ambiguous_or_unsupported";

export type AiCoachActionTool =
  | "create_task"
  | "update_task"
  | "complete_task"
  | "reopen_task"
  | "delete_task"
  | "create_goal"
  | "update_goal"
  | "create_habit"
  | "update_habit"
  | "complete_habit_today"
  | "undo_habit_today"
  | "create_calendar_event"
  | "navigate_to_module";

export interface AiCoachHistoryMessage {
  role: "user" | "assistant";
  content: string;
  intent?: AiCoachIntent;
  referencedTaskIds?: string[];
  referencedGoalIds?: string[];
  referencedHabitIds?: string[];
  referencedEventIds?: string[];
}

export interface AiCoachPlannedAction {
  tool: AiCoachActionTool;
  summary: string;
  params: Record<string, unknown>;
}

export interface AiCoachExecutedActionResult {
  tool: AiCoachActionTool;
  status: "succeeded" | "failed";
  summary: string;
  recordId?: string;
  error?: string;
}

export interface AiCoachUserProfileContext {
  uid: string;
  displayName?: string | null;
  email?: string | null;
}

export type VoiceInputLanguage = "auto" | "en" | "hi" | "kn";
export type VoiceResponseLanguage = "same" | "en" | "hi" | "kn";
export type VoiceLanguageCode = "en" | "hi" | "kn";
export type VoiceSpeechSpeed = "slow" | "normal" | "fast";

export interface VoiceOption {
  id: string;
  label: string;
  provider: string;
  languages: VoiceLanguageCode[];
  gender: string;
}

export interface VoiceStatusResponse {
  stt: {
    available: boolean;
    engine: string;
    model: string;
    cliPresent: boolean;
    modelPresent: boolean;
    ffmpegAvailable: boolean;
    supportedLanguages: VoiceInputLanguage[];
  };
  tts: {
    available: boolean;
    providers: string[];
    supportedLanguages: VoiceLanguageCode[];
    voices: VoiceOption[];
  };
}

export interface VoiceTranscribeResponse {
  text: string;
  detectedLanguage: VoiceLanguageCode;
  requestedLanguage: VoiceInputLanguage;
  languageUncertain: boolean;
  transcriptUncertain: boolean;
  model: string;
  audioDurationMs: number;
  latencyMs: number;
}

export type AiCoachInteractionMode = "text" | "voice";

export interface VoiceSynthesizeRequest {
  workspaceId: string;
  text: string;
  language?: VoiceLanguageCode;
  voice?: string;
  speed?: VoiceSpeechSpeed;
}

export interface VoicePreferences {
  inputLanguage: VoiceInputLanguage;
  responseLanguage: VoiceResponseLanguage;
  speechSpeed: VoiceSpeechSpeed;
  voiceId: string;
  autoSpeakResponses: boolean;
}

export interface AiCoachWorkspaceContext {
  workspaceId: string;
  workspaceName: string;
  workspaceKind: "prebuilt" | "custom";
  selectedProfiles?: string[];
  enabledModules?: string[];
}

export interface AiCoachOrchestrationRequest {
  workspaceId: string;
  workspaceContext?: AiCoachWorkspaceContext;
  conversationId?: string;
  prompt: string;
  todayIso: string;
  inputLanguage?: VoiceInputLanguage;
  responseLanguage?: VoiceResponseLanguage;
  speechUncertain?: boolean;
  interactionMode?: AiCoachInteractionMode;
  userProfile?: AiCoachUserProfileContext;
  history?: AiCoachHistoryMessage[];
  snapshot: {
    tasks: Array<{
      id: string;
      title: string;
      description?: string;
      status: string;
      priority: string;
      category: string;
      tags?: string[];
      dueDate: string | null;
      dueTime?: string | null;
      goalId?: string | null;
    }>;
    goals: Array<{
      id: string;
      title: string;
      description?: string;
      status: string;
      priority: string;
      category?: string;
      progressPercent: number;
      targetDate: string | null;
      milestoneCount?: number;
      completedMilestoneCount?: number;
    }>;
    habits: Array<{
      id: string;
      title: string;
      category?: string;
      frequency: string;
      status: string;
      dailyTarget?: number;
      todayCount?: number;
      completedToday?: boolean;
      currentStreak: number;
      bestStreak: number;
      weeklyRate: number;
    }>;
    focusSessions: Array<{
      id: string;
      mode: string;
      status: string;
      durationMinutes: number;
      date: string;
      taskId?: string | null;
      taskTitle?: string;
      notes?: string;
    }>;
    calendarEvents?: Array<{
      id: string;
      title: string;
      description?: string;
      date: string;
      endDate?: string;
      allDay?: boolean;
      startTime?: string | null;
      endTime?: string | null;
      linkedTaskId?: string | null;
      linkedGoalId?: string | null;
    }>;
  };
}

export interface AiCoachOrchestrationResponse {
  status: "ok" | "model_unavailable" | "needs_clarification" | "action_ready";
  generatedWithAi: boolean;
  model: string;
  unavailableReason: string | null;
  observed: AiCoachObservedSummary;
  aiGuidance: string;
  suggestedPriorities: string[];
  intent?: AiCoachIntent;
  clarificationQuestion?: string | null;
  plannedActions?: AiCoachPlannedAction[];
  referencedEntityIds?: {
    tasks?: string[];
    goals?: string[];
    habits?: string[];
    events?: string[];
  };
  showObservedSnapshot?: boolean;
  responseLanguage?: VoiceLanguageCode;
}

export interface AiCoachExecutionFeedbackRequest {
  workspaceId: string;
  prompt: string;
  todayIso: string;
  inputLanguage?: VoiceInputLanguage;
  responseLanguage?: VoiceResponseLanguage;
  interactionMode?: AiCoachInteractionMode;
  executedActions: AiCoachExecutedActionResult[];
}

export interface VoiceChatStreamRequest extends AiCoachOrchestrationRequest {
  voice?: string;
  speed?: VoiceSpeechSpeed;
  autoSpeak?: boolean;
}

export type VoiceStreamEvent =
  | { type: "meta"; payload: Omit<AiCoachOrchestrationResponse, "aiGuidance"> & { aiGuidance?: string } }
  | { type: "immediate"; payload: AiCoachOrchestrationResponse }
  | { type: "text_delta"; delta: string }
  | { type: "sentence_ready"; index: number; text: string; language: VoiceLanguageCode; sentenceMs: number }
  | {
      type: "audio_chunk";
      index: number;
      text: string;
      language: VoiceLanguageCode;
      voice: string;
      provider: string;
      durationMs: number;
      synthMs: number;
      wavBase64: string;
    }
  | { type: "audio_error"; index: number; code: string; message: string }
  | {
      type: "done";
      payload: AiCoachOrchestrationResponse;
      metrics?: { llmTtftMs?: number; llmFirstSentenceMs?: number; llmTotalMs?: number };
    };

export interface AiCoachExecutionFeedbackResponse {
  generatedWithAi: boolean;
  model: string;
  aiGuidance: string;
  responseLanguage?: VoiceLanguageCode;
}

/** Desktop <-> Rust IPC bridge: native health probe. */
export interface HealthStatus {
  status: string;
  version: string;
}

/** Standard API error body. */
export interface ApiError {
  code: string;
  message: string;
}

/**
 * Backend-verified Premium entitlement read model (frontend <-> backend).
 *
 * The backend derives the user id from the verified Firebase token and returns
 * the canonical `users/{uid}/subscription/current` entitlement. Payment
 * activation itself is NOT exposed here — real payment verification is pending
 * the separate YouPI-PG compatibility/security audit (ARCHITECTURE.md §11).
 */
export interface PremiumEntitlementResponse {
  subscription: UserSubscription;
}

/**
 * MAX Premium payment lifecycle. Mirrors
 * `backend/services/premium_payment_service.py`. Only verified settlement
 * (`RECONCILED`, via admin manual approval or bank-statement import) activates
 * Premium; user-submitted UTR claims stay in `PENDING_ADMIN_VERIFICATION`.
 */
export type PremiumPaymentStatus =
  | "INITIATED"
  | "ACTIVE"
  | "PENDING_ADMIN_VERIFICATION"
  | "OBSERVED_SUCCESS"
  | "MANUAL_REVIEW"
  | "RECONCILED"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";

/** UPI payment instructions returned by YouPI-PG for manual verification checkout. */
export interface PremiumPaymentInstructions {
  payeeVpa: string;
  payeeName: string;
  upiUri: string | null;
  qrSvg: string | null;
  amount: string;
  currency: string;
}

/** Auditable lifecycle transition entry on a payment order. */
export interface VerificationHistoryEntry {
  action: string;
  actorUid: string | null;
  actorEmail?: string | null;
  utr?: string | null;
  reason?: string | null;
  notes?: string | null;
  timestamp: string | null;
}

/** Safe, server-controlled payment record returned to the owning user. */
export interface PremiumPaymentRecord {
  orderId: string | null;
  paymentId: string | null;
  status: PremiumPaymentStatus;
  amountPaise: number;
  currency: string;
  provider: string;
  observedStatus: string | null;
  settlementStatus: string | null;
  paymentMethod: string | null;
  transactionReference: string | null;
  utrSubmittedAt?: string | null;
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  paymentInstructions?: PremiumPaymentInstructions | null;
  verificationHistory?: VerificationHistoryEntry[];
  createdAt: string | null;
  updatedAt: string | null;
  lastWebhookAt: string | null;
}

/** Response of `POST /premium/payments/orders` (checkout initiation). */
export interface PremiumPaymentOrderResponse {
  orderId: string;
  paymentId: string | null;
  status: PremiumPaymentStatus;
  amountPaise: number;
  currency: string;
  provider: string;
  checkoutUrl: string | null;
  paymentInstructions?: PremiumPaymentInstructions | null;
  transactionReference?: string | null;
  utrSubmittedAt?: string | null;
  createdAt: string | null;
  message: string;
}

/** Request payload of `POST /premium/payments/orders/{orderId}/utr`. */
export interface SubmitPaymentUtrRequest {
  utr: string;
}

/** Response of `POST /premium/payments/orders/{orderId}/utr`. */
export interface SubmitPaymentUtrResponse {
  payment: PremiumPaymentRecord;
}

/** Response of `GET /premium/admin/access`. */
export interface AdminAccessResponse {
  isAdmin: boolean;
}

/** Administrator payment review item enriched with account metadata. */
export interface AdminPaymentReviewItem extends PremiumPaymentRecord {
  uid: string;
  userEmail: string | null;
  userDisplayName: string | null;
  reviewedByUid: string | null;
  reviewedByEmail: string | null;
}

/** Summary counts across payment statuses for the administrator dashboard. */
export interface AdminPaymentSummaryCounts {
  total: number;
  pendingVerification: number;
  approved: number;
  rejected: number;
  awaitingUtr: number;
}

/** Response of `GET /premium/admin/payments`. */
export interface AdminPaymentListResponse {
  payments: AdminPaymentReviewItem[];
  counts?: AdminPaymentSummaryCounts;
}

/** Permanent administrator audit entry stored in `premium-admin-audit`. */
export interface AdminAuditRecord {
  id: string;
  action: string;
  uid: string;
  orderId: string;
  utr: string | null;
  amountPaise: number | null;
  currency: string | null;
  adminUid: string | null;
  adminEmail: string | null;
  reason: string | null;
  notes: string | null;
  createdAt: string | null;
}

/** Response of `GET /premium/admin/audit`. */
export interface AdminAuditListResponse {
  audit: AdminAuditRecord[];
}

/** Response of `POST /premium/admin/payments/{uid}/{orderId}/approve|reject`. */
export interface AdminPaymentDecisionResponse {
  payment: AdminPaymentReviewItem;
  subscription?: UserSubscription | null;
}

/** Response of `GET /premium/payments/{orderId}`. */
export interface PremiumPaymentStatusResponse {
  payment: PremiumPaymentRecord;
}

/** Response of `GET /premium/payments`. */
export interface PremiumPaymentListResponse {
  payments: PremiumPaymentRecord[];
}

/** Response of `GET /advanced-ai/access`. */
export interface AdvancedAiAccessResponse {
  hasAccess: boolean;
  plan: UserSubscription["plan"];
  status: UserSubscription["status"];
}

export interface AdvancedAiTimePeriodMetric {
  period: string;
  label: string;
  completedTasks: number;
  completedHabits: number;
  focusMinutes: number;
}

export interface AdvancedAiRecurringProblem {
  id: string;
  category: string;
  title: string;
  detail: string;
  severity: "low" | "medium" | "high";
}

export interface AdvancedAiDeepIntelligence {
  sufficientData: boolean;
  sufficiencyNote: string;
  dataSpanDays: number;
  totalObservedRecords: number;
  productivePeriods: AdvancedAiTimePeriodMetric[];
  weekdayActivity: AdvancedAiTimePeriodMetric[];
  mostProductiveWindow: string | null;
  leastProductiveWindow: string | null;
  bestWeekday: string | null;
  recurringProblems: AdvancedAiRecurringProblem[];
  narrative: string | null;
}

export interface AdvancedAiWorkspaceLoad {
  workspaceId: string;
  workspaceName: string;
  kind: "prebuilt" | "custom";
  status: string;
  profiles: string[];
  pendingItems: number;
  overdueItems: number;
  activeModulesCount: number;
  loadScore: number;
}

export interface AdvancedAiScheduleConflict {
  date: string;
  severity: "medium" | "high";
  reason: string;
  involvedItems: string[];
}

export interface AdvancedAiCrossWorkspace {
  workspaceCount: number;
  activeWorkspaceCount: number;
  sufficientMultiWorkspaceData: boolean;
  summaryNote: string;
  workspaces: AdvancedAiWorkspaceLoad[];
  conflicts: AdvancedAiScheduleConflict[];
  workloadRecommendations: string[];
  narrative: string | null;
}

export interface AdvancedAiPlannedDayTask {
  id: string;
  title: string;
  priority: string;
  reason: string;
}

export interface AdvancedAiWeeklyDayPlan {
  dateIso: string;
  dayLabel: string;
  focusRecommendation: string;
  plannedTasks: AdvancedAiPlannedDayTask[];
  existingEventsCount: number;
  estimatedLoad: "light" | "balanced" | "heavy";
}

export interface AdvancedAiSuggestedMilestoneTask {
  title: string;
  priority: "low" | "medium" | "high" | "urgent";
  dueDate: string | null;
  goalId: string | null;
  rationale: string;
}

export interface AdvancedAiGoalBreakdown {
  goalId: string | null;
  goalTitle: string;
  suggestedMilestones: string[];
  suggestedTasks: AdvancedAiSuggestedMilestoneTask[];
}

export interface AdvancedAiIntelligentPlanning {
  weeklyStrategy: AdvancedAiWeeklyDayPlan[];
  prioritizedQueue: Array<{
    id: string;
    title: string;
    priority: string;
    dueDate: string | null;
    scoreReason: string;
  }>;
  goalBreakdown: AdvancedAiGoalBreakdown | null;
  narrative: string | null;
}

export interface AdvancedAiPredictiveWarning {
  level: "info" | "warning" | "critical";
  title: string;
  evidence: string;
  recommendedAction: string;
}

export interface AdvancedAiPredictiveInsights {
  sufficientHistory: boolean;
  overdueCount: number;
  averageDaysOverdue: number;
  overdueTrendLabel: string;
  upcoming7dDueCount: number;
  weeklyCompletionVelocity: number | null;
  workloadPressureLabel: "insufficient_data" | "low" | "moderate" | "high" | "overloaded";
  workloadPressureExplanation: string;
  scheduleConflicts: AdvancedAiScheduleConflict[];
  warnings: AdvancedAiPredictiveWarning[];
}

export interface AdvancedAiStrategyBaseline {
  pendingTasks: number;
  overdueTasks: number;
  habitConsistencyPercent: number;
  weeklyFocusMinutes: number;
}

export interface AdvancedAiStrategyEvaluation {
  outcome: "awaiting_more_data" | "improved" | "unchanged" | "declined";
  summary: string;
  evaluatedAt: string;
  current: AdvancedAiStrategyBaseline;
}

export interface AdvancedAiStrategyRecord {
  id: string;
  title: string;
  recommendation: string;
  focusArea: string;
  status: "active" | "applied" | "evaluated";
  createdAt: string;
  baseline: AdvancedAiStrategyBaseline;
  evaluation: AdvancedAiStrategyEvaluation | null;
}

export interface AdvancedAiPersonalizedStrategy {
  sufficientHistory: boolean;
  summaryNote: string;
  currentRecommendations: AdvancedAiStrategyRecord[];
  effectivenessHistory: AdvancedAiStrategyRecord[];
  narrative: string | null;
}

export interface AdvancedAiAnalysisRequest {
  workspaceId: string;
  todayIso: string;
  prompt?: string;
  focusGoalId?: string | null;
  saveStrategySnapshot?: boolean;
}

export interface AdvancedAiAnalysisResponse {
  generatedAt: string;
  generatedWithAi: boolean;
  model: string;
  unavailableReason: string | null;
  answer: string | null;
  deepIntelligence: AdvancedAiDeepIntelligence;
  crossWorkspace: AdvancedAiCrossWorkspace;
  intelligentPlanning: AdvancedAiIntelligentPlanning;
  predictiveInsights: AdvancedAiPredictiveInsights;
  personalizedStrategy: AdvancedAiPersonalizedStrategy;
}

export interface AdvancedAiStrategyStatusRequest {
  status: "applied" | "evaluated";
  todayIso: string;
}

export interface AdvancedAiStrategyStatusResponse {
  strategy: AdvancedAiStrategyRecord;
}
