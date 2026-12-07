/**
 * Datenzugriff des Workers als Schnittstelle. Die echte Umsetzung spricht mit
 * Supabase (supabase.ts), die Tests mit einem Speicher im Arbeitsspeicher.
 * So bleibt die Logik in api.ts frei von Netzwerk und prüfbar.
 */
import type { Feature, PlanId } from "../src/lib/plans/config";
import type { SubscriptionStatus } from "../src/lib/plans/entitlements";

export interface AuthUser {
  id: string;
  email: string;
  confirmed: boolean;
}

export interface SubRow {
  user_id: string;
  plan: PlanId;
  status: SubscriptionStatus;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_price_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  billing_interval: "month" | "year" | null;
  trial_end: string | null;
  started_at: string | null;
  canceled_at: string | null;
}

export interface GrantRow {
  id: string;
  user_id: string;
  plan: PlanId | null;
  features: Feature[];
  until: string | null;
  reason: string;
  created_at: string;
  created_by: string | null;
}

export interface OverrideRow {
  user_id: string;
  feature: Feature;
  enabled: boolean;
}

export interface FlagRow {
  feature: Feature;
  enabled: boolean;
  note: string | null;
  updated_at: string;
}

export interface SettingsRow {
  maintenance: boolean;
  message: string | null;
  beta_all: boolean;
}

export interface AuditInput {
  actor: string;
  actor_email: string | null;
  action: string;
  target: string | null;
  detail: Record<string, unknown>;
}

export interface AuditRow extends AuditInput {
  id: number;
  at: string;
}

export interface UserRow {
  id: string;
  email: string;
  created_at: string;
  plan: PlanId;
  status: SubscriptionStatus;
  period_end: string | null;
  cancel_at_period_end: boolean;
}

export interface Repo {
  /** Prüft den Zugangstoken bei Supabase Auth. null: ungültig oder abgelaufen. */
  userFromToken(token: string): Promise<AuthUser | null>;
  isAdmin(userId: string): Promise<boolean>;

  subscription(userId: string): Promise<SubRow | null>;
  subscriptionByCustomer(customerId: string): Promise<SubRow | null>;
  saveSubscription(userId: string, patch: Partial<SubRow>): Promise<void>;
  paidSubscriptions(): Promise<SubRow[]>;

  grants(userIds: string[]): Promise<GrantRow[]>;
  addGrant(row: Omit<GrantRow, "id" | "created_at">): Promise<GrantRow>;
  removeGrant(id: string): Promise<GrantRow | null>;
  overrides(userIds: string[]): Promise<OverrideRow[]>;
  setOverride(userId: string, feature: Feature, value: boolean | null, by: string): Promise<void>;
  flags(): Promise<FlagRow[]>;
  setFlag(feature: Feature, enabled: boolean, note: string | null, by: string): Promise<FlagRow>;
  settings(): Promise<SettingsRow>;
  saveSettings(s: SettingsRow, by: string): Promise<SettingsRow>;

  /** Hängt einen Eintrag an das Protokoll; schlägt das fehl, unterbleibt die Aktion. */
  audit(entry: AuditInput): Promise<void>;
  auditList(limit: number): Promise<AuditRow[]>;

  /** "new": erstmals, "retry": schon gesehen, aber nicht fertig, "done": erledigt. */
  claimEvent(id: string, type: string): Promise<"new" | "retry" | "done">;
  finishEvent(id: string): Promise<void>;

  findUsers(q: string): Promise<UserRow[]>;
  accountCounts(): Promise<{ accounts: number; new30: number }>;
  exportUser(userId: string): Promise<Record<string, unknown>>;
  deleteUser(userId: string): Promise<void>;
}
