export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      ai_call_features: {
        Row: {
          code: string
          description: string
        }
        ComputedFields: never
        Insert: {
          code: string
          description: string
        }
        Update: {
          code?: string
          description?: string
        }
        Relationships: []
      }
      ai_call_purposes: {
        Row: {
          code: string
          description: string
          feature: string
        }
        ComputedFields: never
        Insert: {
          code: string
          description: string
          feature: string
        }
        Update: {
          code?: string
          description?: string
          feature?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_call_purposes_feature_fkey"
            columns: ["feature"]
            isOneToOne: false
            referencedRelation: "ai_call_features"
            referencedColumns: ["code"]
          },
        ]
      }
      ai_calls: {
        Row: {
          cached_input_tokens: number
          cost_usd: number | null
          created_at: string
          id: string
          input_tokens: number
          model: string
          output_tokens: number
          purpose: string
          reasoning_tokens: number
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          cached_input_tokens: number
          cost_usd?: number | null
          created_at?: string
          id?: string
          input_tokens: number
          model: string
          output_tokens: number
          purpose: string
          reasoning_tokens: number
          unit_id: string
        }
        Update: {
          cached_input_tokens?: number
          cost_usd?: number | null
          created_at?: string
          id?: string
          input_tokens?: number
          model?: string
          output_tokens?: number
          purpose?: string
          reasoning_tokens?: number
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_calls_purpose_fkey"
            columns: ["purpose"]
            isOneToOne: false
            referencedRelation: "ai_call_purposes"
            referencedColumns: ["code"]
          },
        ]
      }
      ai_client_usage: {
        Row: {
          client_id: string
          last_used_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          last_used_at?: string
          user_id: string
        }
        Update: {
          client_id?: string
          last_used_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage_daily: {
        Row: {
          day: string
          extracted_count: number
        }
        ComputedFields: never
        Insert: {
          day: string
          extracted_count?: number
        }
        Update: {
          day?: string
          extracted_count?: number
        }
        Relationships: []
      }
      apple_client_secret_rotations: {
        Row: {
          expires_at: string
          id: string
          rotated_at: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          id?: string
          rotated_at?: string
        }
        Update: {
          expires_at?: string
          id?: string
          rotated_at?: string
        }
        Relationships: []
      }
      drain_leases: {
        Row: {
          locked_until: string
          name: string
        }
        ComputedFields: never
        Insert: {
          locked_until?: string
          name: string
        }
        Update: {
          locked_until?: string
          name?: string
        }
        Relationships: []
      }
      event_participants: {
        Row: {
          event_id: string
          member_id: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          member_id: string
        }
        Update: {
          event_id?: string
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_participants_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_participants_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          all_day: boolean
          created_at: string
          created_by_member_id: string
          end_at: string | null
          end_place_id: string | null
          end_tz: string | null
          id: string
          kind: string
          note: string | null
          participants_everyone: boolean
          start_at: string
          start_place_id: string | null
          start_tz: string | null
          title: string
          trip_id: string
          tz_disambig_side: string | null
          tz_disambig_transit_id: string | null
          visibility: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean
          created_at?: string
          created_by_member_id: string
          end_at?: string | null
          end_place_id?: string | null
          end_tz?: string | null
          id?: string
          kind?: string
          note?: string | null
          participants_everyone?: boolean
          start_at: string
          start_place_id?: string | null
          start_tz?: string | null
          title: string
          trip_id: string
          tz_disambig_side?: string | null
          tz_disambig_transit_id?: string | null
          visibility: string
        }
        Update: {
          all_day?: boolean
          created_at?: string
          created_by_member_id?: string
          end_at?: string | null
          end_place_id?: string | null
          end_tz?: string | null
          id?: string
          kind?: string
          note?: string | null
          participants_everyone?: boolean
          start_at?: string
          start_place_id?: string | null
          start_tz?: string | null
          title?: string
          trip_id?: string
          tz_disambig_side?: string | null
          tz_disambig_transit_id?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_created_by_member_id_fkey"
            columns: ["created_by_member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_end_place_id_fkey"
            columns: ["end_place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_place_id_fkey"
            columns: ["start_place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_tz_disambig_transit_id_fkey"
            columns: ["tz_disambig_transit_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          color: string
          created_at: string
          icon: string
          id: string
          key: string | null
          name: string
          sort_order: number
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          color: string
          created_at?: string
          icon: string
          id?: string
          key?: string | null
          name: string
          sort_order: number
          trip_id: string
        }
        Update: {
          color?: string
          created_at?: string
          icon?: string
          id?: string
          key?: string | null
          name?: string
          sort_order?: number
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_splits: {
        Row: {
          expense_id: string
          member_id: string
        }
        ComputedFields: never
        Insert: {
          expense_id: string
          member_id: string
        }
        Update: {
          expense_id?: string
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_splits_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_splits_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          category_id: string
          created_at: string
          created_by_member_id: string
          id: string
          local_currency: string
          local_price: number
          note: string | null
          paid_at: string
          payer_member_id: string
          place_id: string | null
          rate_to_default: number
          split_everyone: boolean
          splittable: boolean
          trip_id: string
          tz_disambig_side: string | null
          tz_disambig_transit_id: string | null
          visibility: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          created_at?: string
          created_by_member_id: string
          id?: string
          local_currency: string
          local_price: number
          note?: string | null
          paid_at?: string
          payer_member_id: string
          place_id?: string | null
          rate_to_default: number
          split_everyone?: boolean
          splittable?: boolean
          trip_id: string
          tz_disambig_side?: string | null
          tz_disambig_transit_id?: string | null
          visibility: string
        }
        Update: {
          category_id?: string
          created_at?: string
          created_by_member_id?: string
          id?: string
          local_currency?: string
          local_price?: number
          note?: string | null
          paid_at?: string
          payer_member_id?: string
          place_id?: string | null
          rate_to_default?: number
          split_everyone?: boolean
          splittable?: boolean
          trip_id?: string
          tz_disambig_side?: string | null
          tz_disambig_transit_id?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_created_by_member_id_fkey"
            columns: ["created_by_member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_payer_member_id_fkey"
            columns: ["payer_member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_tz_disambig_transit_id_fkey"
            columns: ["tz_disambig_transit_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          app_version: string | null
          body: string
          created_at: string
          id: string
          kind: string
          path: string | null
          platform: string | null
          status: string
          theme: string | null
          timezone: string | null
          user_agent: string | null
          user_id: string
          viewport: string | null
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          body: string
          created_at?: string
          id?: string
          kind: string
          path?: string | null
          platform?: string | null
          status?: string
          theme?: string | null
          timezone?: string | null
          user_agent?: string | null
          user_id: string
          viewport?: string | null
        }
        Update: {
          app_version?: string | null
          body?: string
          created_at?: string
          id?: string
          kind?: string
          path?: string | null
          platform?: string | null
          status?: string
          theme?: string | null
          timezone?: string | null
          user_agent?: string | null
          user_id?: string
          viewport?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      flight_api_cache: {
        Row: {
          cache_key: string
          fetched_at: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          fetched_at?: string
          payload: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          fetched_at?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      guest_upgrade_tickets: {
        Row: {
          created_at: string
          expires_at: string
          guest_user_id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          guest_user_id: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          expires_at?: string
          guest_user_id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guest_upgrade_tickets_guest_user_id_fkey"
            columns: ["guest_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      inbound_drafts: {
        Row: {
          created_at: string
          email_id: string
          event_id: string | null
          expense_id: string | null
          id: string
          kind: string
          payload: NonNullable<Json>
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_id: string
          event_id?: string | null
          expense_id?: string | null
          id?: string
          kind: string
          payload: NonNullable<Json>
          status?: string
        }
        Update: {
          created_at?: string
          email_id?: string
          event_id?: string | null
          expense_id?: string | null
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "inbound_drafts_email_id_fkey"
            columns: ["email_id"]
            isOneToOne: false
            referencedRelation: "inbound_emails"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inbound_drafts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inbound_drafts_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      inbound_emails: {
        Row: {
          body_text: string | null
          diag: Json | null
          extract_error: string | null
          extract_error_kind: string | null
          extracted: Json | null
          extracted_at: string | null
          id: string
          merged_into: string | null
          message_id: string | null
          next_retry_at: string | null
          raw: string | null
          received_at: string
          recipient: string
          retry_count: number
          sender: string
          size: number | null
          status: string
          subject: string | null
          trip_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          body_text?: string | null
          diag?: Json | null
          extract_error?: string | null
          extract_error_kind?: string | null
          extracted?: Json | null
          extracted_at?: string | null
          id?: string
          merged_into?: string | null
          message_id?: string | null
          next_retry_at?: string | null
          raw?: string | null
          received_at?: string
          recipient: string
          retry_count?: number
          sender: string
          size?: number | null
          status?: string
          subject?: string | null
          trip_id?: string | null
          user_id?: string | null
        }
        Update: {
          body_text?: string | null
          diag?: Json | null
          extract_error?: string | null
          extract_error_kind?: string | null
          extracted?: Json | null
          extracted_at?: string | null
          id?: string
          merged_into?: string | null
          message_id?: string | null
          next_retry_at?: string | null
          raw?: string | null
          received_at?: string
          recipient?: string
          retry_count?: number
          sender?: string
          size?: number | null
          status?: string
          subject?: string | null
          trip_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inbound_emails_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "inbound_emails"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inbound_emails_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inbound_emails_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          body: string
          created_at: string
          created_by_member_id: string
          id: string
          lock_expires_at: string | null
          lock_token: string | null
          locked_by_member_id: string | null
          trip_id: string
          updated_at: string
          visibility: string
          can_see_note: boolean | null
        }
        ComputedFields: "can_see_note"
        Insert: {
          body: string
          created_at?: string
          created_by_member_id: string
          id?: string
          lock_expires_at?: string | null
          lock_token?: string | null
          locked_by_member_id?: string | null
          trip_id: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by_member_id?: string
          id?: string
          lock_expires_at?: string | null
          lock_token?: string | null
          locked_by_member_id?: string | null
          trip_id?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_created_by_member_id_fkey"
            columns: ["created_by_member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_locked_by_member_id_fkey"
            columns: ["locked_by_member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      places: {
        Row: {
          created_at: string
          created_by_member_id: string
          formatted_address: string | null
          google_place_id: string | null
          icon: string
          id: string
          lat: number | null
          lng: number | null
          locality: string | null
          location_dismissed: boolean
          name: string
          note: string | null
          region: string | null
          tentative: boolean
          trip_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_member_id: string
          formatted_address?: string | null
          google_place_id?: string | null
          icon?: string
          id?: string
          lat?: number | null
          lng?: number | null
          locality?: string | null
          location_dismissed?: boolean
          name: string
          note?: string | null
          region?: string | null
          tentative?: boolean
          trip_id: string
          visibility: string
        }
        Update: {
          created_at?: string
          created_by_member_id?: string
          formatted_address?: string | null
          google_place_id?: string | null
          icon?: string
          id?: string
          lat?: number | null
          lng?: number | null
          locality?: string | null
          location_dismissed?: boolean
          name?: string
          note?: string | null
          region?: string | null
          tentative?: boolean
          trip_id?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "places_created_by_member_id_fkey"
            columns: ["created_by_member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "places_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      receipt_link_candidates: {
        Row: {
          first_seen: string
          host: string
          last_seen: string
          sample_url: string | null
          seen_count: number
          skipped_unsubscribe: boolean
        }
        ComputedFields: never
        Insert: {
          first_seen?: string
          host: string
          last_seen?: string
          sample_url?: string | null
          seen_count?: number
          skipped_unsubscribe?: boolean
        }
        Update: {
          first_seen?: string
          host?: string
          last_seen?: string
          sample_url?: string | null
          seen_count?: number
          skipped_unsubscribe?: boolean
        }
        Relationships: []
      }
      todo_assignees: {
        Row: {
          member_id: string
          todo_id: string
        }
        ComputedFields: never
        Insert: {
          member_id: string
          todo_id: string
        }
        Update: {
          member_id?: string
          todo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "todo_assignees_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "todo_assignees_todo_id_fkey"
            columns: ["todo_id"]
            isOneToOne: false
            referencedRelation: "todos"
            referencedColumns: ["id"]
          },
        ]
      }
      todo_completions: {
        Row: {
          completed_at: string
          member_id: string
          todo_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string
          member_id: string
          todo_id: string
        }
        Update: {
          completed_at?: string
          member_id?: string
          todo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "todo_completions_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "todo_completions_todo_id_fkey"
            columns: ["todo_id"]
            isOneToOne: false
            referencedRelation: "todos"
            referencedColumns: ["id"]
          },
        ]
      }
      todo_likes: {
        Row: {
          created_at: string
          member_id: string
          todo_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          member_id: string
          todo_id: string
        }
        Update: {
          created_at?: string
          member_id?: string
          todo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "todo_likes_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "todo_likes_todo_id_fkey"
            columns: ["todo_id"]
            isOneToOne: false
            referencedRelation: "todos"
            referencedColumns: ["id"]
          },
        ]
      }
      todos: {
        Row: {
          assignee_everyone: boolean
          created_at: string
          created_by_member_id: string
          done: boolean
          event_id: string | null
          id: string
          kind: string
          priority: string
          title: string
          trip_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          assignee_everyone?: boolean
          created_at?: string
          created_by_member_id: string
          done?: boolean
          event_id?: string | null
          id?: string
          kind?: string
          priority?: string
          title: string
          trip_id: string
          visibility?: string
        }
        Update: {
          assignee_everyone?: boolean
          created_at?: string
          created_by_member_id?: string
          done?: boolean
          event_id?: string | null
          id?: string
          kind?: string
          priority?: string
          title?: string
          trip_id?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "todos_created_by_member_id_fkey"
            columns: ["created_by_member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "todos_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "todos_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_invites: {
        Row: {
          created_at: string
          created_by_member_id: string | null
          token: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_member_id?: string | null
          token: string
          trip_id: string
        }
        Update: {
          created_at?: string
          created_by_member_id?: string | null
          token?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_invites_created_by_member_id_fkey"
            columns: ["created_by_member_id"]
            isOneToOne: false
            referencedRelation: "trip_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_invites_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: true
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_members: {
        Row: {
          color: number | null
          display_name: string
          id: string
          is_admin: boolean
          joined_at: string
          kind: string
          left_at: string | null
          trip_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          color?: number | null
          display_name: string
          id?: string
          is_admin?: boolean
          joined_at?: string
          kind: string
          left_at?: string | null
          trip_id: string
          user_id?: string | null
        }
        Update: {
          color?: number | null
          display_name?: string
          id?: string
          is_admin?: boolean
          joined_at?: string
          kind?: string
          left_at?: string | null
          trip_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trip_members_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_pin_options: {
        Row: {
          created_at: string
          icon: string
          id: string
          label: string
          sort_order: number
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          icon: string
          id?: string
          label: string
          sort_order: number
          trip_id: string
        }
        Update: {
          created_at?: string
          icon?: string
          id?: string
          label?: string
          sort_order?: number
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_pin_options_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trips: {
        Row: {
          created_at: string
          default_currency: string
          default_timezone: string | null
          end_date: string | null
          id: string
          last_activity_at: string
          start_date: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_currency?: string
          default_timezone?: string | null
          end_date?: string | null
          id?: string
          last_activity_at?: string
          start_date?: string | null
          title: string
        }
        Update: {
          created_at?: string
          default_currency?: string
          default_timezone?: string | null
          end_date?: string | null
          id?: string
          last_activity_at?: string
          start_date?: string | null
          title?: string
        }
        Relationships: []
      }
      user_stats_daily: {
        Row: {
          active_count: number | null
          day: string
          registered_count: number
        }
        ComputedFields: never
        Insert: {
          active_count?: number | null
          day: string
          registered_count: number
        }
        Update: {
          active_count?: number | null
          day?: string
          registered_count?: number
        }
        Relationships: []
      }
      users: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          google_uid: string | null
          id: string
          import_token: string | null
          is_admin: boolean
          is_anonymous: boolean
          monthly_email_cap_override: number | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          google_uid?: string | null
          id: string
          import_token?: string | null
          is_admin?: boolean
          is_anonymous?: boolean
          monthly_email_cap_override?: number | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          google_uid?: string | null
          id?: string
          import_token?: string | null
          is_admin?: boolean
          is_anonymous?: boolean
          monthly_email_cap_override?: number | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acquire_note_lock: { Args: { p_note_id: string }; Returns: Json }
      admin_active_user_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      admin_ai_connections: {
        Args: Record<PropertyKey, never>
        Returns: {
          client_name: string
          granted_at: string
          last_used_at: string
          user_id: string
        }[]
      }
      admin_ai_cost_daily: {
        Args: { p_since: string }
        Returns: {
          cost_usd: number
          day: string
          feature: string
          units: number
        }[]
      }
      admin_ai_cost_summary: {
        Args: { p_since: string }
        Returns: {
          calls: number
          cost_usd: number
          feature: string
          units: number
        }[]
      }
      admin_rate_limited_email_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      admin_user_usage: {
        Args: Record<PropertyKey, never>
        Returns: {
          cap_override: number
          display_name: string
          email: string
          failed_count: number
          imports_this_month: number
          last_active_at: string
          providers: string[]
          registered_at: string
          trip_count: number
          user_id: string
        }[]
      }
      assign_inbound_email_trip: {
        Args: { p_id: string; p_trip_id: string }
        Returns: undefined
      }
      can_complete_todo: {
        Args: { p_member_id: string; p_todo_id: string }
        Returns: boolean
      }
      can_see_note: {
        Args: {
          p_note: Omit<
            Database["public"]["Tables"]["notes"]["Row"],
            Database["public"]["Tables"]["notes"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      clear_trip_tz_disambig: {
        Args: { p_trip_ids: string[] }
        Returns: undefined
      }
      compute_active_user_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      copy_trip: {
        Args: {
          p_default_currency: string
          p_display_name: string
          p_end_date: string
          p_events: Json
          p_source_trip_id: string
          p_start_date: string
          p_title: string
        }
        Returns: string
      }
      create_event: {
        Args: {
          p_all_day: boolean
          p_end_at: string
          p_end_place: Json
          p_end_tz: string
          p_kind: string
          p_note: string
          p_participant_member_ids: string[]
          p_participants_everyone: boolean
          p_start_at: string
          p_start_place: Json
          p_start_tz: string
          p_title: string
          p_trip_id: string
          p_tz_disambig_side: string
          p_tz_disambig_transit_id: string
          p_visibility: string
        }
        Returns: string
      }
      create_expense: {
        Args: {
          p_category_id: string
          p_local_currency: string
          p_local_price: number
          p_note: string
          p_paid_at: string
          p_payer_member_id: string
          p_place: Json
          p_rate_to_default: number
          p_split_everyone: boolean
          p_split_member_ids: string[]
          p_splittable: boolean
          p_trip_id: string
          p_tz_disambig_side: string
          p_tz_disambig_transit_id: string
          p_visibility: string
        }
        Returns: string
      }
      create_guest_upgrade_ticket: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      create_note: {
        Args: { p_body: string; p_trip_id: string; p_visibility: string }
        Returns: string
      }
      create_place: {
        Args: {
          p_formatted_address: string
          p_google_place_id: string
          p_icon: string
          p_lat: number
          p_lng: number
          p_locality: string
          p_name: string
          p_note: string
          p_region: string
          p_tentative: boolean
          p_trip_id: string
          p_visibility: string
        }
        Returns: string
      }
      create_todo: {
        Args: {
          p_kind: string
          p_priority: string
          p_title: string
          p_trip_id: string
          p_visibility: string
        }
        Returns: string
      }
      create_trip: {
        Args: {
          p_client_tz: string
          p_default_currency: string
          p_display_name: string
          p_end_date: string
          p_start_date: string
          p_title: string
        }
        Returns: string
      }
      default_place_icon_for_expense_category: {
        Args: { p_category_key: string }
        Returns: string
      }
      delete_account: { Args: Record<PropertyKey, never>; Returns: undefined }
      delete_expense_returning: { Args: { p_id: string }; Returns: Json }
      delete_note_returning: { Args: { p_id: string }; Returns: Json }
      delete_place_returning: { Args: { p_id: string }; Returns: Json }
      delete_todo_returning: { Args: { p_id: string }; Returns: Json }
      delete_trip: { Args: { p_trip_id: string }; Returns: undefined }
      dismiss_inbound_email: { Args: { p_id: string }; Returns: string[] }
      dismiss_place_location: {
        Args: { p_place_id: string }
        Returns: undefined
      }
      ensure_import_token: { Args: Record<PropertyKey, never>; Returns: string }
      ensure_trip_invite: {
        Args: { p_token: string; p_trip_id: string }
        Returns: string
      }
      finalize_inbound_email_if_resolved: {
        Args: { p_email_id: string; p_uid: string }
        Returns: undefined
      }
      find_or_create_trip_freetext_place: {
        Args: {
          p_icon?: string
          p_lat?: number
          p_lng?: number
          p_member_id: string
          p_name: string
          p_trip_id: string
        }
        Returns: string
      }
      find_or_create_trip_place: {
        Args: {
          p_formatted_address: string
          p_google_place_id: string
          p_icon: string
          p_lat: number
          p_lng: number
          p_locality: string
          p_member_id: string
          p_name: string
          p_region: string
          p_trip_id: string
        }
        Returns: string
      }
      has_due_inbound_work: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      invoke_apple_client_secret_rotation: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      is_active_trip_member: { Args: { _trip_id: string }; Returns: boolean }
      is_app_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_own_member: { Args: { _member_id: string }; Returns: boolean }
      is_trip_admin: { Args: { _trip_id: string }; Returns: boolean }
      join_trip_via_invite: {
        Args: { p_display_name: string; p_token: string }
        Returns: string
      }
      merge_inbound_emails: {
        Args: { p_child: string; p_mode?: string; p_parent: string }
        Returns: undefined
      }
      my_member_id: { Args: { p_trip_id: string }; Returns: string }
      nanoid: { Args: { size?: number }; Returns: string }
      note_lock_lease: { Args: Record<PropertyKey, never>; Returns: string }
      peek_invite: { Args: { p_token: string }; Returns: string }
      pick_member_color: { Args: { p_trip_id: string }; Returns: number }
      rebuild_inbound_drafts: {
        Args: { p_email_id: string }
        Returns: undefined
      }
      record_daily_user_stats: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      record_receipt_link_candidate:
        | {
            Args: { p_host: string; p_sample_url?: string }
            Returns: undefined
          }
        | {
            Args: {
              p_host: string
              p_sample_url?: string
              p_skipped_unsubscribe?: boolean
            }
            Returns: undefined
          }
      redeem_guest_upgrade_ticket: {
        Args: { p_token: string }
        Returns: undefined
      }
      regenerate_trip_invite: {
        Args: { p_token: string; p_trip_id: string }
        Returns: string
      }
      release_lease: { Args: { p_name: string }; Returns: undefined }
      release_note_lock: {
        Args: { p_note_id: string; p_token: string }
        Returns: undefined
      }
      remove_trip_member: { Args: { p_member_id: string }; Returns: undefined }
      renew_note_lock: {
        Args: { p_note_id: string; p_token: string }
        Returns: boolean
      }
      resolve_inbound_draft: {
        Args: {
          p_event_id?: string
          p_expense_id?: string
          p_id: string
          p_status: string
        }
        Returns: undefined
      }
      resolve_place_spec: {
        Args: { p_member_id: string; p_spec: Json; p_trip_id: string }
        Returns: string
      }
      resolve_place_to_google: {
        Args: {
          p_formatted_address: string
          p_google_place_id: string
          p_icon: string
          p_lat: number
          p_lng: number
          p_locality: string
          p_name: string
          p_place_id: string
          p_region: string
        }
        Returns: string
      }
      restore_expense: { Args: { p_snapshot: Json }; Returns: undefined }
      restore_inbound_drafts: { Args: { p_ids: string[] }; Returns: undefined }
      restore_note: { Args: { p_snapshot: Json }; Returns: undefined }
      restore_place: { Args: { p_snapshot: Json }; Returns: undefined }
      restore_todo: { Args: { p_snapshot: Json }; Returns: undefined }
      save_note: {
        Args: {
          p_body: string
          p_note_id: string
          p_token: string
          p_visibility: string
        }
        Returns: boolean
      }
      seed_default_expense_categories: {
        Args: { _trip_id: string }
        Returns: undefined
      }
      seed_default_trip_pin_options: {
        Args: { _trip_id: string }
        Returns: undefined
      }
      set_event_reservation: {
        Args: { p_done?: boolean; p_event_id: string; p_needs: boolean }
        Returns: undefined
      }
      set_place_location: {
        Args: { p_lat: number; p_lng: number; p_place_id: string }
        Returns: undefined
      }
      set_todo_assignees: {
        Args: { p_everyone: boolean; p_member_ids: string[]; p_todo_id: string }
        Returns: undefined
      }
      todo_is_done: {
        Args: { p_everyone: boolean; p_todo_id: string; p_trip_id: string }
        Returns: boolean
      }
      trip_member_avatars: {
        Args: { p_trip_id: string }
        Returns: {
          avatar_url: string
          member_id: string
        }[]
      }
      try_acquire_lease: {
        Args: { p_name: string; p_ttl_seconds: number }
        Returns: boolean
      }
      unmerge_inbound_email: { Args: { p_id: string }; Returns: undefined }
      update_event: {
        Args: {
          p_all_day: boolean
          p_end_at: string
          p_end_place: Json
          p_end_tz: string
          p_event_id: string
          p_kind: string
          p_note: string
          p_participant_member_ids: string[]
          p_participants_everyone: boolean
          p_start_at: string
          p_start_place: Json
          p_start_tz: string
          p_title: string
          p_tz_disambig_side: string
          p_tz_disambig_transit_id: string
          p_visibility: string
        }
        Returns: undefined
      }
      update_expense: {
        Args: {
          p_category_id: string
          p_expense_id: string
          p_local_currency: string
          p_local_price: number
          p_note: string
          p_paid_at: string
          p_payer_member_id: string
          p_place: Json
          p_rate_to_default: number
          p_split_everyone: boolean
          p_split_member_ids: string[]
          p_splittable: boolean
          p_tz_disambig_side: string
          p_tz_disambig_transit_id: string
          p_visibility: string
        }
        Returns: undefined
      }
      update_place: {
        Args: {
          p_icon: string
          p_note: string
          p_place_id: string
          p_tentative: boolean
          p_visibility: string
        }
        Returns: undefined
      }
      validate_tz_disambig: {
        Args: {
          p_trip_id: string
          p_tz_disambig_side: string
          p_tz_disambig_transit_id: string
        }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
