/**
 * Database types for supabase/migrations/20261207120000_core_schema.sql.
 *
 * Hand-written to match the migration exactly. Once the Supabase CLI is linked, replace with:
 *   npx supabase gen types typescript --project-id ymelrgpmeavgxahztjvf --schema public > src/lib/db/types.ts
 * and keep the convenience aliases at the bottom.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamps = { created_at: string; updated_at: string };

export type Gender = "female" | "male" | "non_binary" | "other" | "prefer_not_to_say";
export type Relationship = "self" | "partner" | "family" | "friend" | "other";
export type BirthTimeAccuracy = "exact" | "approximate" | "unknown";
export type ChartType = "birth_chart" | "vimshottari_dasha";
export type PlanId = "free" | "premium" | "pro";
export type SubscriptionStatus = "pending" | "active" | "expired" | "cancelled" | "refunded";
export type BillingCycle = "monthly" | "yearly" | "one_time";
export type PaymentProvider = "khalti" | "esewa" | "manual";
export type ConversationType =
  | "general" | "birth_chart" | "career" | "relationship" | "dasha" | "transit" | "compatibility" | "horoscope";
export type MessageRole = "user" | "assistant" | "system" | "tool";

type UserProfileRow = Timestamps & {
  id: string;
  full_name: string | null;
  username: string | null;
  email: string | null;
  avatar_url: string | null;
  date_of_birth: string | null;
  gender: Gender | null;
  country: string | null;
  timezone: string | null;
};

type UserPreferencesRow = Timestamps & {
  id: string;
  user_id: string;
  preferred_language: "en" | "ne" | "hi";
  preferred_astrology_system: "vedic";
  preferred_chart_style: "north_indian" | "south_indian" | "east_indian";
  notification_preferences: Json;
  theme_preference: "dark" | "light" | "system";
};

type BirthProfileRow = Timestamps & {
  id: string;
  user_id: string;
  profile_name: string;
  full_name: string | null;
  relationship: Relationship;
  birth_date: string;
  birth_time: string | null;
  birth_time_accuracy: BirthTimeAccuracy;
  birth_time_fold: 0 | 1 | null;
  birth_timezone: string;
  birth_place: string;
  latitude: number;
  longitude: number;
  place_id: string | null;
  is_default: boolean;
};

type SavedChartRow = {
  id: string;
  user_id: string;
  birth_profile_id: string;
  chart_type: ChartType;
  chart_data: Json;
  calculation_settings: Json;
  birth_input: Json;
  input_fingerprint: string;
  settings_fingerprint: string;
  engine_version: string;
  calculated_at: string;
  created_at: string;
};

type SubscriptionRow = Timestamps & {
  id: string;
  user_id: string;
  plan_id: PlanId;
  status: SubscriptionStatus;
  billing_cycle: BillingCycle;
  starts_at: string;
  expires_at: string | null;
  payment_provider: PaymentProvider | null;
};

type UserUsageRow = {
  id: string;
  user_id: string;
  feature_name: string;
  usage_count: number;
  usage_date: string;
  created_at: string;
};

type AiConversationRow = Timestamps & {
  id: string;
  user_id: string;
  birth_profile_id: string | null;
  title: string;
  conversation_type: ConversationType;
};

type AiMessageRow = {
  id: string;
  conversation_id: string;
  user_id: string;
  role: MessageRole;
  content: string;
  metadata: Json;
  created_at: string;
};

/** Make keys optional (columns with defaults / nullable). */
type Opt<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

type Table<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      user_profiles: Table<UserProfileRow, Opt<UserProfileRow, Exclude<keyof UserProfileRow, "id">>>;
      user_preferences: Table<
        UserPreferencesRow,
        Opt<UserPreferencesRow, Exclude<keyof UserPreferencesRow, "user_id">>
      >;
      birth_profiles: Table<
        BirthProfileRow,
        Opt<
          BirthProfileRow,
          | "id" | "user_id" | "full_name" | "relationship" | "birth_time" | "birth_time_accuracy"
          | "birth_time_fold" | "place_id" | "is_default" | "created_at" | "updated_at"
        >
      >;
      saved_charts: Table<SavedChartRow, Opt<SavedChartRow, "id" | "created_at">>;
      subscriptions: Table<
        SubscriptionRow,
        Opt<SubscriptionRow, "id" | "expires_at" | "payment_provider" | "created_at" | "updated_at">
      >;
      user_usage: Table<UserUsageRow, Opt<UserUsageRow, "id" | "usage_count" | "usage_date" | "created_at">>;
      ai_conversations: Table<
        AiConversationRow,
        Opt<AiConversationRow, "id" | "user_id" | "birth_profile_id" | "title" | "conversation_type" | "created_at" | "updated_at">
      >;
      ai_messages: Table<AiMessageRow, Opt<AiMessageRow, "id" | "user_id" | "metadata" | "created_at">>;
    };
    Views: { [_ in never]: never };
    Functions: {
      increment_usage: {
        Args: { p_user_id: string; p_feature: string; p_amount?: number; p_limit?: number | null };
        Returns: number | null;
      };
      set_default_birth_profile: {
        Args: { p_profile_id: string };
        Returns: undefined;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicTables = Database["public"]["Tables"];
export type Row<T extends keyof PublicTables> = PublicTables[T]["Row"];
export type InsertRow<T extends keyof PublicTables> = PublicTables[T]["Insert"];
export type UpdateRow<T extends keyof PublicTables> = PublicTables[T]["Update"];

export type UserProfile = Row<"user_profiles">;
export type UserPreferences = Row<"user_preferences">;
export type BirthProfile = Row<"birth_profiles">;
export type SavedChart = Row<"saved_charts">;
export type Subscription = Row<"subscriptions">;
export type UserUsage = Row<"user_usage">;
export type AiConversation = Row<"ai_conversations">;
export type AiMessage = Row<"ai_messages">;
