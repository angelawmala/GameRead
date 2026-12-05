// Generated from the GameRead Supabase project (ezazitgpgakwlgfvsdqp) on 2026-11-29.
// Regenerate with: npx supabase gen types typescript --project-id ezazitgpgakwlgfvsdqp
// Drop this in as src/types/supabase.ts and point createClient<Database>(...) at it.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      alerts: {
        Row: {
          acknowledged: boolean
          child_id: string
          created_at: string
          id: string
          message: string
          severity: string
          type: string
        }
        Insert: {
          acknowledged?: boolean
          child_id: string
          created_at?: string
          id?: string
          message: string
          severity: string
          type: string
        }
        Update: {
          acknowledged?: boolean
          child_id?: string
          created_at?: string
          id?: string
          message?: string
          severity?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "alerts_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      assignments: {
        Row: {
          book_id: string
          child_id: string
          due_date: string
          id: string
          progress_pct: number
          status: string
          target_minutes: number
        }
        Insert: {
          book_id: string
          child_id: string
          due_date: string
          id?: string
          progress_pct?: number
          status?: string
          target_minutes: number
        }
        Update: {
          book_id?: string
          child_id?: string
          due_date?: string
          id?: string
          progress_pct?: number
          status?: string
          target_minutes?: number
        }
        Relationships: [
          {
            foreignKeyName: "assignments_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      device_apps: {
        Row: { child_id: string; exe_name: string; last_seen: string; title: string | null }
        Insert: { child_id: string; exe_name: string; last_seen?: string; title?: string | null }
        Update: { child_id?: string; exe_name?: string; last_seen?: string; title?: string | null }
        Relationships: [
          {
            foreignKeyName: "device_apps_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      book_progress: {
        Row: { book_id: string; child_id: string; current_page: number }
        Insert: { book_id: string; child_id: string; current_page?: number }
        Update: { book_id?: string; child_id?: string; current_page?: number }
        Relationships: [
          {
            foreignKeyName: "book_progress_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "book_progress_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      books: {
        Row: {
          added_by_parent_id: string | null
          author: string
          content_path: string | null
          cover_accent: string
          cover_color: string
          cover_motif: string
          id: string
          level: string
          original_filename: string | null
          original_path: string | null
          source_format: string | null
          title: string
          total_pages: number
        }
        Insert: {
          added_by_parent_id?: string | null
          author: string
          content_path?: string | null
          cover_accent: string
          cover_color: string
          cover_motif: string
          id?: string
          level: string
          original_filename?: string | null
          original_path?: string | null
          source_format?: string | null
          title: string
          total_pages: number
        }
        Update: {
          added_by_parent_id?: string | null
          author?: string
          content_path?: string | null
          cover_accent?: string
          cover_color?: string
          cover_motif?: string
          id?: string
          level?: string
          original_filename?: string | null
          original_path?: string | null
          source_format?: string | null
          title?: string
          total_pages?: number
        }
        Relationships: []
      }
      children: {
        Row: {
          age_band: string
          avatar_key: string | null
          device_name: string | null
          family_code: string
          id: string
          last_active: string | null
          name: string
          nickname: string | null
          parent_id: string
          reading_level: string
        }
        Insert: {
          age_band: string
          avatar_key?: string | null
          device_name?: string | null
          family_code?: string
          id?: string
          last_active?: string | null
          name: string
          nickname?: string | null
          parent_id: string
          reading_level: string
        }
        Update: {
          age_band?: string
          avatar_key?: string | null
          device_name?: string | null
          family_code?: string
          id?: string
          last_active?: string | null
          name?: string
          nickname?: string | null
          parent_id?: string
          reading_level?: string
        }
        Relationships: []
      }
      current_reads: {
        Row: { book_id: string; child_id: string }
        Insert: { book_id: string; child_id: string }
        Update: { book_id?: string; child_id?: string }
        Relationships: [
          {
            foreignKeyName: "current_reads_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "current_reads_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      live_state: {
        Row: {
          child_id: string
          lockdown_active: boolean
          lockdown_app_name: string | null
          lockdown_variant: string | null
          paused: boolean
          session_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          child_id: string
          lockdown_active?: boolean
          lockdown_app_name?: string | null
          lockdown_variant?: string | null
          paused?: boolean
          session_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          child_id?: string
          lockdown_active?: boolean
          lockdown_app_name?: string | null
          lockdown_variant?: string | null
          paused?: boolean
          session_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_state_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: true
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_state_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "reading_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      playtime_ledger: {
        Row: {
          child_id: string
          created_at: string
          id: string
          kind: string
          minutes: number
          note: string
          session_id: string | null
        }
        Insert: {
          child_id: string
          created_at?: string
          id?: string
          kind: string
          minutes: number
          note?: string
          session_id?: string | null
        }
        Update: {
          child_id?: string
          created_at?: string
          id?: string
          kind?: string
          minutes?: number
          note?: string
          session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "playtime_ledger_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playtime_ledger_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "reading_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      preferences: {
        Row: {
          font_scale: string
          notify_alerts: boolean
          notify_weekly_report: boolean
          reader_theme: string
          report_frequency: string
          user_id: string
        }
        Insert: {
          font_scale?: string
          notify_alerts?: boolean
          notify_weekly_report?: boolean
          reader_theme?: string
          report_frequency?: string
          user_id: string
        }
        Update: {
          font_scale?: string
          notify_alerts?: boolean
          notify_weekly_report?: boolean
          reader_theme?: string
          report_frequency?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          child_id: string | null
          display_name: string | null
          email: string | null
          id: string
          role: string
          username: string | null
        }
        Insert: {
          child_id?: string | null
          display_name?: string | null
          email?: string | null
          id: string
          role: string
          username?: string | null
        }
        Update: {
          child_id?: string | null
          display_name?: string | null
          email?: string | null
          id?: string
          role?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_sessions: {
        Row: {
          bonus_minutes: number
          book_id: string
          child_id: string
          ended_at: string | null
          ended_by: string | null
          id: string
          pages_read: number
          started_at: string
          state: string
          verified_minutes: number
        }
        Insert: {
          bonus_minutes?: number
          book_id: string
          child_id: string
          ended_at?: string | null
          ended_by?: string | null
          id?: string
          pages_read?: number
          started_at?: string
          state?: string
          verified_minutes?: number
        }
        Update: {
          bonus_minutes?: number
          book_id?: string
          child_id?: string
          ended_at?: string | null
          ended_by?: string | null
          id?: string
          pages_read?: number
          started_at?: string
          state?: string
          verified_minutes?: number
        }
        Relationships: [
          {
            foreignKeyName: "reading_sessions_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_sessions_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      reward_settings: {
        Row: { base_minutes: number; bonus_cap_minutes: number; child_id: string; daily_cap_minutes: number; ratio: number; required_minutes: number }
        Insert: { base_minutes?: number; bonus_cap_minutes?: number; child_id: string; daily_cap_minutes?: number; ratio?: number; required_minutes?: number }
        Update: { base_minutes?: number; bonus_cap_minutes?: number; child_id?: string; daily_cap_minutes?: number; ratio?: number; required_minutes?: number }
        Relationships: [
          {
            foreignKeyName: "reward_settings_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: true
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      rules: {
        Row: { child_id: string; exe_name: string; id: string; kind: string; path: string | null }
        Insert: { child_id: string; exe_name: string; id?: string; kind: string; path?: string | null }
        Update: { child_id?: string; exe_name?: string; id?: string; kind?: string; path?: string | null }
        Relationships: [
          {
            foreignKeyName: "rules_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_blocks: {
        Row: { child_id: string; day: number; hour: number; id: string; kind: string }
        Insert: { child_id: string; day: number; hour: number; id?: string; kind: string }
        Update: { child_id?: string; day?: number; hour?: number; id?: string; kind?: string }
        Relationships: [
          {
            foreignKeyName: "schedule_blocks_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: { [_ in never]: never }
    Functions: {
      clear_lockdown: { Args: { p_child: string }; Returns: Database["public"]["Tables"]["live_state"]["Row"] }
      end_play: { Args: { p_child: string }; Returns: Database["public"]["Tables"]["live_state"]["Row"] }
      end_session: {
        Args: { p_ended_by: string; p_session: string }
        Returns: Database["public"]["Tables"]["reading_sessions"]["Row"]
      }
      get_stats: { Args: { p_child: string }; Returns: Json }
      pair_device: {
        Args: { p_code: string }
        Returns: Database["public"]["Tables"]["profiles"]["Row"]
      }
      email_for_identifier: { Args: { p_identifier: string }; Returns: string }
      set_exit_pin: { Args: { p_child: string; p_pin: string }; Returns: undefined }
      set_child_profile: { Args: { p_child: string; p_avatar_key: string | null; p_nickname: string | null }; Returns: Json }
      exit_pin_is_set: { Args: { p_child: string }; Returns: boolean }
      verify_exit_pin: { Args: { p_child: string; p_pin: string }; Returns: Json }
      get_wallet: {
        Args: { p_child: string }
        Returns: {
          balance_minutes: number
          cap_remaining_minutes: number
          daily_cap_minutes: number
          spent_minutes: number
          today_earned_minutes: number
          total_earned_minutes: number
          total_read_minutes: number
          today_read_minutes: number
          required_minutes: number
        }[]
      }
      parent_override: { Args: { p_child: string }; Returns: Database["public"]["Tables"]["live_state"]["Row"] }
      pause_session: { Args: { p_session: string }; Returns: Database["public"]["Tables"]["live_state"]["Row"] }
      record_progress: {
        Args: { p_page: number; p_pages: number; p_session: string; p_verified: number }
        Returns: undefined
      }
      resume_session: { Args: { p_session: string }; Returns: Database["public"]["Tables"]["live_state"]["Row"] }
      simulate_blocked_app: {
        Args: { p_child: string; p_variant?: string }
        Returns: Database["public"]["Tables"]["live_state"]["Row"]
      }
      spend_playtime: {
        Args: { p_child: string; p_minutes: number; p_note?: string }
        Returns: Database["public"]["Tables"]["playtime_ledger"]["Row"]
      }
      start_play: { Args: { p_child: string; p_minutes: number }; Returns: Database["public"]["Tables"]["live_state"]["Row"] }
      start_session: {
        Args: { p_book: string; p_child: string }
        Returns: Database["public"]["Tables"]["reading_sessions"]["Row"]
      }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}
