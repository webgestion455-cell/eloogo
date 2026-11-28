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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: Json
          entity: string | null
          id: number
          tenant_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: Json
          entity?: string | null
          id?: never
          tenant_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: Json
          entity?: string | null
          id?: never
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      client_runtime_errors: {
        Row: {
          build: string
          error_type: string
          id: number
          message: string
          occurred_at: string
          received_at: string
          route: string
          stack: string
          user_agent: string
        }
        Insert: {
          build?: string
          error_type?: string
          id?: never
          message: string
          occurred_at?: string
          received_at?: string
          route?: string
          stack?: string
          user_agent?: string
        }
        Update: {
          build?: string
          error_type?: string
          id?: never
          message?: string
          occurred_at?: string
          received_at?: string
          route?: string
          stack?: string
          user_agent?: string
        }
        Relationships: []
      }
      contact_message_replies: {
        Row: {
          author_avatar_url: string | null
          author_id: string | null
          author_name: string | null
          body_html: string
          body_text: string
          contact_message_id: string
          created_at: string
          delivery_error: string | null
          delivery_status: string
          id: string
          provider_message_id: string | null
        }
        Insert: {
          author_avatar_url?: string | null
          author_id?: string | null
          author_name?: string | null
          body_html: string
          body_text: string
          contact_message_id: string
          created_at?: string
          delivery_error?: string | null
          delivery_status?: string
          id?: string
          provider_message_id?: string | null
        }
        Update: {
          author_avatar_url?: string | null
          author_id?: string | null
          author_name?: string | null
          body_html?: string
          body_text?: string
          contact_message_id?: string
          created_at?: string
          delivery_error?: string | null
          delivery_status?: string
          id?: string
          provider_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_message_replies_contact_message_id_fkey"
            columns: ["contact_message_id"]
            isOneToOne: false
            referencedRelation: "contact_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_messages: {
        Row: {
          company: string | null
          created_at: string
          email: string
          handled: boolean
          id: string
          message: string
          name: string
          phone: string | null
          topic: string | null
        }
        Insert: {
          company?: string | null
          created_at?: string
          email: string
          handled?: boolean
          id?: string
          message: string
          name: string
          phone?: string | null
          topic?: string | null
        }
        Update: {
          company?: string | null
          created_at?: string
          email?: string
          handled?: boolean
          id?: string
          message?: string
          name?: string
          phone?: string | null
          topic?: string | null
        }
        Relationships: []
      }
      customers: {
        Row: {
          created_at: string
          email: string | null
          id: string
          name: string
          orders_count: number
          phone: string | null
          points: number
          tenant_id: string
          total_spent: number
        }
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          name: string
          orders_count?: number
          phone?: string | null
          points?: number
          tenant_id: string
          total_spent?: number
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          orders_count?: number
          phone?: string | null
          points?: number
          tenant_id?: string
          total_spent?: number
        }
        Relationships: [
          {
            foreignKeyName: "customers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_audit_events: {
        Row: {
          actor_id: string | null
          after_state: Json | null
          before_state: Json | null
          created_at: string
          event_type: string
          id: string
          source: string
          tenant_id: string
        }
        Insert: {
          actor_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          event_type: string
          id?: string
          source?: string
          tenant_id: string
        }
        Update: {
          actor_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          event_type?: string
          id?: string
          source?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_audit_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_country_policies: {
        Row: {
          country_code: string
          enabled: boolean
          max_delivery_fee: number | null
          max_distance_km: number | null
          settings: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          country_code: string
          enabled?: boolean
          max_delivery_fee?: number | null
          max_distance_km?: number | null
          settings?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          country_code?: string
          enabled?: boolean
          max_delivery_fee?: number | null
          max_distance_km?: number | null
          settings?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      delivery_economic_observations: {
        Row: {
          confidence: number | null
          country_code: string
          created_at: string
          currency: string | null
          fetched_at: string
          freshness_seconds: number
          id: string
          metadata: Json
          metric: string
          observed_at: string
          region_code: string | null
          source_name: string
          source_url: string | null
          unit: string
          value: number
        }
        Insert: {
          confidence?: number | null
          country_code: string
          created_at?: string
          currency?: string | null
          fetched_at?: string
          freshness_seconds?: number
          id?: string
          metadata?: Json
          metric: string
          observed_at: string
          region_code?: string | null
          source_name: string
          source_url?: string | null
          unit: string
          value: number
        }
        Update: {
          confidence?: number | null
          country_code?: string
          created_at?: string
          currency?: string | null
          fetched_at?: string
          freshness_seconds?: number
          id?: string
          metadata?: Json
          metric?: string
          observed_at?: string
          region_code?: string | null
          source_name?: string
          source_url?: string | null
          unit?: string
          value?: number
        }
        Relationships: []
      }
      delivery_engine_jobs: {
        Row: {
          attempts: number
          created_at: string
          id: string
          job_type: string
          last_error_code: string | null
          lock_token: string | null
          locked_at: string | null
          payload: Json
          run_after: string
          status: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          job_type: string
          last_error_code?: string | null
          lock_token?: string | null
          locked_at?: string | null
          payload?: Json
          run_after?: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          job_type?: string
          last_error_code?: string | null
          lock_token?: string | null
          locked_at?: string | null
          payload?: Json
          run_after?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_engine_jobs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_profiles: {
        Row: {
          administrative_area: string | null
          country_code: string | null
          created_at: string
          currency: string
          default_vehicle: string
          last_error_at: string | null
          last_error_code: string | null
          last_geocoded_at: string | null
          last_pricing_refresh_at: string | null
          last_zone_refresh_at: string | null
          locality: string | null
          management_mode: string
          next_refresh_at: string | null
          origin_lat: number | null
          origin_lng: number | null
          pending_pricing_config: Json | null
          pricing_config: Json
          provider_key: string | null
          provider_status: string
          source_metadata: Json
          status: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          administrative_area?: string | null
          country_code?: string | null
          created_at?: string
          currency?: string
          default_vehicle?: string
          last_error_at?: string | null
          last_error_code?: string | null
          last_geocoded_at?: string | null
          last_pricing_refresh_at?: string | null
          last_zone_refresh_at?: string | null
          locality?: string | null
          management_mode?: string
          next_refresh_at?: string | null
          origin_lat?: number | null
          origin_lng?: number | null
          pending_pricing_config?: Json | null
          pricing_config?: Json
          provider_key?: string | null
          provider_status?: string
          source_metadata?: Json
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          administrative_area?: string | null
          country_code?: string | null
          created_at?: string
          currency?: string
          default_vehicle?: string
          last_error_at?: string | null
          last_error_code?: string | null
          last_geocoded_at?: string | null
          last_pricing_refresh_at?: string | null
          last_zone_refresh_at?: string | null
          locality?: string | null
          management_mode?: string
          next_refresh_at?: string | null
          origin_lat?: number | null
          origin_lng?: number | null
          pending_pricing_config?: Json | null
          pricing_config?: Json
          provider_key?: string | null
          provider_status?: string
          source_metadata?: Json
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_profiles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_provider_settings: {
        Row: {
          enabled: boolean
          provider_key: string
          public_config: Json
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          enabled?: boolean
          provider_key: string
          public_config?: Json
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          provider_key?: string
          public_config?: Json
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      delivery_quotes: {
        Row: {
          access_surcharge: number
          base_transport_cost: number
          breakdown: Json
          commercial_margin: number
          confidence: number | null
          consumed_at: string | null
          created_at: string
          currency: string
          destination_lat: number
          destination_lng: number
          expires_at: string
          final_fee: number
          id: string
          operating_cost: number
          order_id: string | null
          order_subtotal: number
          origin_lat: number
          origin_lng: number
          provider_key: string | null
          route_distance_m: number | null
          route_duration_s: number | null
          source_metadata: Json
          status: string
          tenant_id: string
          vehicle: string
          zone_id: string | null
        }
        Insert: {
          access_surcharge?: number
          base_transport_cost?: number
          breakdown?: Json
          commercial_margin?: number
          confidence?: number | null
          consumed_at?: string | null
          created_at?: string
          currency: string
          destination_lat: number
          destination_lng: number
          expires_at?: string
          final_fee: number
          id?: string
          operating_cost?: number
          order_id?: string | null
          order_subtotal?: number
          origin_lat: number
          origin_lng: number
          provider_key?: string | null
          route_distance_m?: number | null
          route_duration_s?: number | null
          source_metadata?: Json
          status?: string
          tenant_id: string
          vehicle: string
          zone_id?: string | null
        }
        Update: {
          access_surcharge?: number
          base_transport_cost?: number
          breakdown?: Json
          commercial_margin?: number
          confidence?: number | null
          consumed_at?: string | null
          created_at?: string
          currency?: string
          destination_lat?: number
          destination_lng?: number
          expires_at?: string
          final_fee?: number
          id?: string
          operating_cost?: number
          order_id?: string | null
          order_subtotal?: number
          origin_lat?: number
          origin_lng?: number
          provider_key?: string | null
          route_distance_m?: number | null
          route_duration_s?: number | null
          source_metadata?: Json
          status?: string
          tenant_id?: string
          vehicle?: string
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_quotes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_quotes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_quotes_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "delivery_zones"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_zones: {
        Row: {
          active: boolean
          center_lat: number | null
          center_lng: number | null
          confidence: number | null
          fee: number
          geometry_geojson: Json | null
          id: string
          min_order: number
          name: string
          pricing_breakdown: Json
          route_distance_m: number | null
          route_duration_s: number | null
          source_metadata: Json
          tenant_id: string
          zone_code: string | null
          zone_kind: string
        }
        Insert: {
          active?: boolean
          center_lat?: number | null
          center_lng?: number | null
          confidence?: number | null
          fee?: number
          geometry_geojson?: Json | null
          id?: string
          min_order?: number
          name: string
          pricing_breakdown?: Json
          route_distance_m?: number | null
          route_duration_s?: number | null
          source_metadata?: Json
          tenant_id: string
          zone_code?: string | null
          zone_kind?: string
        }
        Update: {
          active?: boolean
          center_lat?: number | null
          center_lng?: number | null
          confidence?: number | null
          fee?: number
          geometry_geojson?: Json | null
          id?: string
          min_order?: number
          name?: string
          pricing_breakdown?: Json
          route_distance_m?: number | null
          route_duration_s?: number | null
          source_metadata?: Json
          tenant_id?: string
          zone_code?: string | null
          zone_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_zones_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      device_login_challenges: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          device_id: string
          expires_at: string
          user_id: string
        }
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          device_id: string
          expires_at: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          device_id?: string
          expires_at?: string
          user_id?: string
        }
        Relationships: []
      }
      dining_tables: {
        Row: {
          id: string
          label: string
          seats: number
          status: string
          tenant_id: string
        }
        Insert: {
          id?: string
          label: string
          seats?: number
          status?: string
          tenant_id: string
        }
        Update: {
          id?: string
          label?: string
          seats?: number
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dining_tables_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      domains: {
        Row: {
          cost: number | null
          created_at: string
          currency: string | null
          expires_at: string | null
          hostname: string
          id: string
          payment_ref: string | null
          price: number | null
          provider: string | null
          provider_ref: string | null
          registered_at: string | null
          source: string
          status: string
          tenant_id: string
          updated_at: string
          verify_token: string
        }
        Insert: {
          cost?: number | null
          created_at?: string
          currency?: string | null
          expires_at?: string | null
          hostname: string
          id?: string
          payment_ref?: string | null
          price?: number | null
          provider?: string | null
          provider_ref?: string | null
          registered_at?: string | null
          source?: string
          status?: string
          tenant_id: string
          updated_at?: string
          verify_token?: string
        }
        Update: {
          cost?: number | null
          created_at?: string
          currency?: string | null
          expires_at?: string | null
          hostname?: string
          id?: string
          payment_ref?: string | null
          price?: number | null
          provider?: string | null
          provider_ref?: string | null
          registered_at?: string | null
          source?: string
          status?: string
          tenant_id?: string
          updated_at?: string
          verify_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "domains_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      drivers: {
        Row: {
          active: boolean
          avatar_path: string | null
          created_at: string
          id: string
          name: string
          phone: string | null
          tenant_id: string
          user_id: string | null
          vehicle: string | null
        }
        Insert: {
          active?: boolean
          avatar_path?: string | null
          created_at?: string
          id?: string
          name: string
          phone?: string | null
          tenant_id: string
          user_id?: string | null
          vehicle?: string | null
        }
        Update: {
          active?: boolean
          avatar_path?: string | null
          created_at?: string
          id?: string
          name?: string
          phone?: string | null
          tenant_id?: string
          user_id?: string | null
          vehicle?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "drivers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      eloogo_public_support_conversations: {
        Row: {
          created_at: string
          id: string
          last_message_at: string
          last_message_preview: string | null
          status: string
          subject: string
          updated_at: string
          visitor_email: string | null
          visitor_name: string
          visitor_token_hash: string
        }
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          status?: string
          subject?: string
          updated_at?: string
          visitor_email?: string | null
          visitor_name: string
          visitor_token_hash: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          status?: string
          subject?: string
          updated_at?: string
          visitor_email?: string | null
          visitor_name?: string
          visitor_token_hash?: string
        }
        Relationships: []
      }
      eloogo_public_support_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string | null
          sender_type: string
        }
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id?: string | null
          sender_type: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_id?: string | null
          sender_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "eloogo_public_support_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "eloogo_public_support_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      eloogo_public_support_push_subscriptions: {
        Row: {
          conversation_id: string
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          subscription: Json
        }
        Insert: {
          conversation_id: string
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          subscription: Json
        }
        Update: {
          conversation_id?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          subscription?: Json
        }
        Relationships: [
          {
            foreignKeyName: "eloogo_public_support_push_subscriptions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "eloogo_public_support_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      eloogo_support_assignment_events: {
        Row: {
          actor_id: string | null
          conversation_id: string
          created_at: string
          event_type: string
          id: string
          new_assignee: string | null
          new_status: string | null
          previous_assignee: string | null
          previous_status: string | null
          tenant_id: string
        }
        Insert: {
          actor_id?: string | null
          conversation_id: string
          created_at?: string
          event_type: string
          id?: string
          new_assignee?: string | null
          new_status?: string | null
          previous_assignee?: string | null
          previous_status?: string | null
          tenant_id: string
        }
        Update: {
          actor_id?: string | null
          conversation_id?: string
          created_at?: string
          event_type?: string
          id?: string
          new_assignee?: string | null
          new_status?: string | null
          previous_assignee?: string | null
          previous_status?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "eloogo_support_assignment_events_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "eloogo_support_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      eloogo_support_canned_replies: {
        Row: {
          active: boolean
          body_html: string
          created_at: string
          created_by: string | null
          id: string
          sort_order: number
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          body_html: string
          created_at?: string
          created_by?: string | null
          id?: string
          sort_order?: number
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          body_html?: string
          created_at?: string
          created_by?: string | null
          id?: string
          sort_order?: number
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      eloogo_support_conversations: {
        Row: {
          assigned_to: string | null
          category: string
          created_at: string
          created_by: string
          first_response_at: string | null
          first_response_due_at: string | null
          id: string
          last_message_at: string
          last_message_preview: string | null
          priority: string
          resolution_due_at: string | null
          resolved_at: string | null
          status: string
          subject: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          category?: string
          created_at?: string
          created_by: string
          first_response_at?: string | null
          first_response_due_at?: string | null
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          priority?: string
          resolution_due_at?: string | null
          resolved_at?: string | null
          status?: string
          subject?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          category?: string
          created_at?: string
          created_by?: string
          first_response_at?: string | null
          first_response_due_at?: string | null
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          priority?: string
          resolution_due_at?: string | null
          resolved_at?: string | null
          status?: string
          subject?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "eloogo_support_conversations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      eloogo_support_knowledge_articles: {
        Row: {
          category: string
          content: string
          created_at: string
          created_by: string | null
          id: string
          slug: string
          status: string
          summary: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          category?: string
          content: string
          created_at?: string
          created_by?: string | null
          id?: string
          slug: string
          status?: string
          summary?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          category?: string
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          slug?: string
          status?: string
          summary?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      eloogo_support_messages: {
        Row: {
          attachment_mime_type: string | null
          attachment_name: string | null
          attachment_path: string | null
          attachment_size: number | null
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
          sender_type: string
          tenant_id: string
        }
        Insert: {
          attachment_mime_type?: string | null
          attachment_name?: string | null
          attachment_path?: string | null
          attachment_size?: number | null
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id: string
          sender_type: string
          tenant_id: string
        }
        Update: {
          attachment_mime_type?: string | null
          attachment_name?: string | null
          attachment_path?: string | null
          attachment_size?: number | null
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_id?: string
          sender_type?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "eloogo_support_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "eloogo_support_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eloogo_support_messages_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      eloogo_support_notes: {
        Row: {
          author_id: string
          body: string
          conversation_id: string
          created_at: string
          id: string
          tenant_id: string
        }
        Insert: {
          author_id: string
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          tenant_id: string
        }
        Update: {
          author_id?: string
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "eloogo_support_notes_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "eloogo_support_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eloogo_support_notes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      eloogo_support_satisfaction_surveys: {
        Row: {
          comment: string | null
          conversation_id: string | null
          expires_at: string
          id: string
          public_conversation_id: string | null
          rating: number | null
          recipient_email: string
          recipient_name: string
          requested_at: string
          subject: string
          submitted_at: string | null
          token_hash: string
        }
        Insert: {
          comment?: string | null
          conversation_id?: string | null
          expires_at?: string
          id?: string
          public_conversation_id?: string | null
          rating?: number | null
          recipient_email: string
          recipient_name?: string
          requested_at?: string
          subject?: string
          submitted_at?: string | null
          token_hash: string
        }
        Update: {
          comment?: string | null
          conversation_id?: string | null
          expires_at?: string
          id?: string
          public_conversation_id?: string | null
          rating?: number | null
          recipient_email?: string
          recipient_name?: string
          requested_at?: string
          subject?: string
          submitted_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "eloogo_support_satisfaction_surveys_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "eloogo_support_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eloogo_support_satisfaction_surveys_public_conversation_id_fkey"
            columns: ["public_conversation_id"]
            isOneToOne: false
            referencedRelation: "eloogo_public_support_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      eloogo_support_sla_escalations: {
        Row: {
          conversation_id: string
          due_at: string
          escalated_at: string
          id: string
          level: number
          metric: string
        }
        Insert: {
          conversation_id: string
          due_at: string
          escalated_at?: string
          id?: string
          level: number
          metric: string
        }
        Update: {
          conversation_id?: string
          due_at?: string
          escalated_at?: string
          id?: string
          level?: number
          metric?: string
        }
        Relationships: [
          {
            foreignKeyName: "eloogo_support_sla_escalations_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "eloogo_support_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      eloogo_support_sla_policy: {
        Row: {
          holidays: string[]
          id: boolean
          timezone: string
          updated_at: string
          updated_by: string | null
          workday_end: string
          workday_start: string
          workdays: number[]
        }
        Insert: {
          holidays?: string[]
          id?: boolean
          timezone?: string
          updated_at?: string
          updated_by?: string | null
          workday_end?: string
          workday_start?: string
          workdays?: number[]
        }
        Update: {
          holidays?: string[]
          id?: boolean
          timezone?: string
          updated_at?: string
          updated_by?: string | null
          workday_end?: string
          workday_start?: string
          workdays?: number[]
        }
        Relationships: []
      }
      email_otps: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          email: string
          expires_at: string
          sent_count: number
          updated_at: string
        }
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          email: string
          expires_at: string
          sent_count?: number
          updated_at?: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          email?: string
          expires_at?: string
          sent_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_outbox: {
        Row: {
          attempts: number
          created_at: string
          id: string
          idempotency_key: string
          last_error: string | null
          last_http_status: number | null
          lock_token: string | null
          locked_at: string | null
          payload: Json
          provider: string | null
          provider_message_id: string | null
          recipient_email: string
          run_after: string
          status: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          idempotency_key: string
          last_error?: string | null
          last_http_status?: number | null
          lock_token?: string | null
          locked_at?: string | null
          payload: Json
          provider?: string | null
          provider_message_id?: string | null
          recipient_email: string
          run_after?: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          idempotency_key?: string
          last_error?: string | null
          last_http_status?: number | null
          lock_token?: string | null
          locked_at?: string | null
          payload?: Json
          provider?: string | null
          provider_message_id?: string | null
          recipient_email?: string
          run_after?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      expo_push_subscriptions: {
        Row: {
          created_at: string
          expo_push_token: string
          id: string
          is_enabled: boolean
          last_used_at: string
          platform: string
          tenant_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expo_push_token: string
          id?: string
          is_enabled?: boolean
          last_used_at?: string
          platform?: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          expo_push_token?: string
          id?: string
          is_enabled?: boolean
          last_used_at?: string
          platform?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expo_push_subscriptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_flags: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          key: string
          scope: string
          scope_value: string | null
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          key: string
          scope?: string
          scope_value?: string | null
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          key?: string
          scope?: string
          scope_value?: string | null
        }
        Relationships: []
      }
      invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          created_by: string
          email: string
          expires_at: string
          id: string
          role: string
          tenant_id: string
          token_hash: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          created_by: string
          email: string
          expires_at?: string
          id?: string
          role: string
          tenant_id: string
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          created_by?: string
          email?: string
          expires_at?: string
          id?: string
          role?: string
          tenant_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount: number
          created_at: string
          currency: string
          hosted_url: string | null
          id: string
          period_end: string | null
          provider_ref: string | null
          status: string
          tenant_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          hosted_url?: string | null
          id?: string
          period_end?: string | null
          provider_ref?: string | null
          status: string
          tenant_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          hosted_url?: string | null
          id?: string
          period_end?: string | null
          provider_ref?: string | null
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ledger_entries: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          id: string
          kind: string
          label: string
          method: string | null
          occurred_at: string
          reconciled: boolean
          reference: string | null
          tenant_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency: string
          id?: string
          kind: string
          label: string
          method?: string | null
          occurred_at?: string
          reconciled?: boolean
          reference?: string | null
          tenant_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          kind?: string
          label?: string
          method?: string | null
          occurred_at?: string
          reconciled?: boolean
          reference?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ledger_entries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_sellers: {
        Row: {
          banner_url: string | null
          city: string | null
          commission_rate: number
          contact_phone: string | null
          country: string
          created_at: string
          description: string | null
          id: string
          logo_url: string | null
          owner_user_id: string
          payout_details: Json
          seller_type: string
          shipping_fee: number
          status: string
          store_name: string
          store_slug: string
          tenant_id: string | null
          updated_at: string
          verified_at: string | null
        }
        Insert: {
          banner_url?: string | null
          city?: string | null
          commission_rate?: number
          contact_phone?: string | null
          country?: string
          created_at?: string
          description?: string | null
          id?: string
          logo_url?: string | null
          owner_user_id: string
          payout_details?: Json
          seller_type: string
          shipping_fee?: number
          status?: string
          store_name: string
          store_slug: string
          tenant_id?: string | null
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          banner_url?: string | null
          city?: string | null
          commission_rate?: number
          contact_phone?: string | null
          country?: string
          created_at?: string
          description?: string | null
          id?: string
          logo_url?: string | null
          owner_user_id?: string
          payout_details?: Json
          seller_type?: string
          shipping_fee?: number
          status?: string
          store_name?: string
          store_slug?: string
          tenant_id?: string | null
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_sellers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_categories: {
        Row: {
          id: string
          name: string
          sort: number
          tenant_id: string
        }
        Insert: {
          id?: string
          name: string
          sort?: number
          tenant_id: string
        }
        Update: {
          id?: string
          name?: string
          sort?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          allergens: string[]
          available: boolean
          category_id: string | null
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          name: string
          options: Json
          price: number
          sort: number
          tenant_id: string
        }
        Insert: {
          allergens?: string[]
          available?: boolean
          category_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          name: string
          options?: Json
          price?: number
          sort?: number
          tenant_id: string
        }
        Update: {
          allergens?: string[]
          available?: boolean
          category_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          name?: string
          options?: Json
          price?: number
          sort?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "menu_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_payment_accounts: {
        Row: {
          account_status: string
          created_at: string
          external_account_ref: string | null
          id: string
          metadata: Json
          provider_id: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          account_status?: string
          created_at?: string
          external_account_ref?: string | null
          id?: string
          metadata?: Json
          provider_id: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          account_status?: string
          created_at?: string
          external_account_ref?: string | null
          id?: string
          metadata?: Json
          provider_id?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_payment_accounts_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "merchant_payment_accounts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_payment_settings: {
        Row: {
          collection_mode: string
          enabled: boolean
          settings: Json
          tenant_id: string
          updated_at: string
        }
        Insert: {
          collection_mode?: string
          enabled?: boolean
          settings?: Json
          tenant_id: string
          updated_at?: string
        }
        Update: {
          collection_mode?: string
          enabled?: boolean
          settings?: Json
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_payment_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_sales_countries: {
        Row: {
          country_code: string
          created_at: string
          enabled: boolean
          id: string
          tenant_id: string
        }
        Insert: {
          country_code: string
          created_at?: string
          enabled?: boolean
          id?: string
          tenant_id: string
        }
        Update: {
          country_code?: string
          created_at?: string
          enabled?: boolean
          id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_sales_countries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_admin_audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          after_state: Json | null
          before_state: Json | null
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          reason: string | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          reason?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          reason?: string | null
        }
        Relationships: []
      }
      mp_cart_items: {
        Row: {
          cart_id: string
          created_at: string
          id: string
          quantity: number
          updated_at: string
          variant_id: string
        }
        Insert: {
          cart_id: string
          created_at?: string
          id?: string
          quantity: number
          updated_at?: string
          variant_id: string
        }
        Update: {
          cart_id?: string
          created_at?: string
          id?: string
          quantity?: number
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_cart_items_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "mp_carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_cart_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "mp_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_carts: {
        Row: {
          buyer_user_id: string | null
          created_at: string
          currency: string
          expires_at: string | null
          guest_session_hash: string | null
          id: string
          status: string
          updated_at: string
        }
        Insert: {
          buyer_user_id?: string | null
          created_at?: string
          currency: string
          expires_at?: string | null
          guest_session_hash?: string | null
          id?: string
          status?: string
          updated_at?: string
        }
        Update: {
          buyer_user_id?: string | null
          created_at?: string
          currency?: string
          expires_at?: string | null
          guest_session_hash?: string | null
          id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      mp_categories: {
        Row: {
          commission_rate_bps: number | null
          created_at: string
          enabled: boolean
          id: string
          name_en: string
          name_fr: string
          parent_id: string | null
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          commission_rate_bps?: number | null
          created_at?: string
          enabled?: boolean
          id?: string
          name_en: string
          name_fr: string
          parent_id?: string | null
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          commission_rate_bps?: number | null
          created_at?: string
          enabled?: boolean
          id?: string
          name_en?: string
          name_fr?: string
          parent_id?: string | null
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "mp_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_commission_rules: {
        Row: {
          category_id: string
          country_code: string | null
          created_at: string
          created_by: string | null
          effective_from: string
          effective_until: string | null
          enabled: boolean
          id: string
          rate_bps: number
        }
        Insert: {
          category_id: string
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          effective_from: string
          effective_until?: string | null
          enabled?: boolean
          id?: string
          rate_bps: number
        }
        Update: {
          category_id?: string
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_until?: string | null
          enabled?: boolean
          id?: string
          rate_bps?: number
        }
        Relationships: [
          {
            foreignKeyName: "mp_commission_rules_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "mp_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_commission_rules_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "mp_countries"
            referencedColumns: ["country_code"]
          },
        ]
      }
      mp_countries: {
        Row: {
          compliance_reviewed: boolean
          country_code: string
          created_at: string
          default_currency: string
          enabled: boolean
          name_en: string
          name_fr: string
          payments_ready: boolean
          seller_onboarding_enabled: boolean
          seller_payouts_ready: boolean
          shipping_ready: boolean
          updated_at: string
        }
        Insert: {
          compliance_reviewed?: boolean
          country_code: string
          created_at?: string
          default_currency: string
          enabled?: boolean
          name_en: string
          name_fr: string
          payments_ready?: boolean
          seller_onboarding_enabled?: boolean
          seller_payouts_ready?: boolean
          shipping_ready?: boolean
          updated_at?: string
        }
        Update: {
          compliance_reviewed?: boolean
          country_code?: string
          created_at?: string
          default_currency?: string
          enabled?: boolean
          name_en?: string
          name_fr?: string
          payments_ready?: boolean
          seller_onboarding_enabled?: boolean
          seller_payouts_ready?: boolean
          shipping_ready?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      mp_inventory: {
        Row: {
          quantity_available: number
          quantity_reserved: number
          updated_at: string
          variant_id: string
        }
        Insert: {
          quantity_available?: number
          quantity_reserved?: number
          updated_at?: string
          variant_id: string
        }
        Update: {
          quantity_available?: number
          quantity_reserved?: number
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_inventory_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: true
            referencedRelation: "mp_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_inventory_reservations: {
        Row: {
          checkout_key: string
          created_at: string
          expires_at: string
          id: string
          quantity: number
          status: string
          updated_at: string
          variant_id: string
        }
        Insert: {
          checkout_key: string
          created_at?: string
          expires_at: string
          id?: string
          quantity: number
          status?: string
          updated_at?: string
          variant_id: string
        }
        Update: {
          checkout_key?: string
          created_at?: string
          expires_at?: string
          id?: string
          quantity?: number
          status?: string
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_inventory_reservations_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "mp_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_ledger_entries: {
        Row: {
          account_kind: string
          amount_minor: number
          created_at: string
          currency: string
          direction: string
          id: string
          idempotency_key: string
          metadata: Json
          order_id: string | null
          seller_order_id: string | null
          source_id: string
          source_type: string
        }
        Insert: {
          account_kind: string
          amount_minor: number
          created_at?: string
          currency: string
          direction: string
          id?: string
          idempotency_key: string
          metadata?: Json
          order_id?: string | null
          seller_order_id?: string | null
          source_id: string
          source_type: string
        }
        Update: {
          account_kind?: string
          amount_minor?: number
          created_at?: string
          currency?: string
          direction?: string
          id?: string
          idempotency_key?: string
          metadata?: Json
          order_id?: string | null
          seller_order_id?: string | null
          source_id?: string
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_ledger_entries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "mp_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_ledger_entries_seller_order_id_fkey"
            columns: ["seller_order_id"]
            isOneToOne: false
            referencedRelation: "mp_seller_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_order_items: {
        Row: {
          category_id_snapshot: string | null
          commission_minor: number
          commission_rate_bps: number
          created_at: string
          currency: string
          id: string
          line_total_minor: number
          product_id: string | null
          product_title_snapshot: string
          quantity: number
          seller_net_minor: number
          seller_order_id: string
          sku_snapshot: string
          unit_price_minor: number
          variant_id: string | null
        }
        Insert: {
          category_id_snapshot?: string | null
          commission_minor: number
          commission_rate_bps: number
          created_at?: string
          currency: string
          id?: string
          line_total_minor: number
          product_id?: string | null
          product_title_snapshot: string
          quantity: number
          seller_net_minor: number
          seller_order_id: string
          sku_snapshot: string
          unit_price_minor: number
          variant_id?: string | null
        }
        Update: {
          category_id_snapshot?: string | null
          commission_minor?: number
          commission_rate_bps?: number
          created_at?: string
          currency?: string
          id?: string
          line_total_minor?: number
          product_id?: string | null
          product_title_snapshot?: string
          quantity?: number
          seller_net_minor?: number
          seller_order_id?: string
          sku_snapshot?: string
          unit_price_minor?: number
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mp_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "mp_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_order_items_seller_order_id_fkey"
            columns: ["seller_order_id"]
            isOneToOne: false
            referencedRelation: "mp_seller_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "mp_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_order_receipts: {
        Row: {
          amount_minor: number
          created_at: string
          currency: string
          id: string
          issued_at: string
          order_id: string
          receipt_data: Json
          receipt_number: string
        }
        Insert: {
          amount_minor: number
          created_at?: string
          currency: string
          id?: string
          issued_at?: string
          order_id: string
          receipt_data: Json
          receipt_number: string
        }
        Update: {
          amount_minor?: number
          created_at?: string
          currency?: string
          id?: string
          issued_at?: string
          order_id?: string
          receipt_data?: Json
          receipt_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_order_receipts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "mp_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_orders: {
        Row: {
          buyer_email: string | null
          buyer_user_id: string | null
          created_at: string
          currency: string
          discount_total_minor: number
          grand_total_minor: number
          guest_access_token_hash: string | null
          id: string
          idempotency_key: string
          order_number: string
          placed_at: string
          shipping_address: Json
          shipping_total_minor: number
          status: string
          subtotal_minor: number
          tax_total_minor: number
          updated_at: string
        }
        Insert: {
          buyer_email?: string | null
          buyer_user_id?: string | null
          created_at?: string
          currency: string
          discount_total_minor?: number
          grand_total_minor: number
          guest_access_token_hash?: string | null
          id?: string
          idempotency_key: string
          order_number: string
          placed_at?: string
          shipping_address?: Json
          shipping_total_minor?: number
          status?: string
          subtotal_minor: number
          tax_total_minor?: number
          updated_at?: string
        }
        Update: {
          buyer_email?: string | null
          buyer_user_id?: string | null
          created_at?: string
          currency?: string
          discount_total_minor?: number
          grand_total_minor?: number
          guest_access_token_hash?: string | null
          id?: string
          idempotency_key?: string
          order_number?: string
          placed_at?: string
          shipping_address?: Json
          shipping_total_minor?: number
          status?: string
          subtotal_minor?: number
          tax_total_minor?: number
          updated_at?: string
        }
        Relationships: []
      }
      mp_payment_attempts: {
        Row: {
          amount_minor: number
          created_at: string
          currency: string
          id: string
          idempotency_key: string
          order_id: string
          provider: string
          provider_payload: Json
          provider_reference: string | null
          status: string
          updated_at: string
          verified_at: string | null
        }
        Insert: {
          amount_minor: number
          created_at?: string
          currency: string
          id?: string
          idempotency_key: string
          order_id: string
          provider: string
          provider_payload?: Json
          provider_reference?: string | null
          status?: string
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          amount_minor?: number
          created_at?: string
          currency?: string
          id?: string
          idempotency_key?: string
          order_id?: string
          provider?: string
          provider_payload?: Json
          provider_reference?: string | null
          status?: string
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mp_payment_attempts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "mp_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_product_media: {
        Row: {
          alt_text: string
          created_at: string
          id: string
          media_type: string
          object_key: string
          product_id: string
          sort_order: number
        }
        Insert: {
          alt_text?: string
          created_at?: string
          id?: string
          media_type: string
          object_key: string
          product_id: string
          sort_order?: number
        }
        Update: {
          alt_text?: string
          created_at?: string
          id?: string
          media_type?: string
          object_key?: string
          product_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "mp_product_media_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "mp_products"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_product_variants: {
        Row: {
          active: boolean
          attributes: Json
          created_at: string
          id: string
          price_minor: number | null
          product_id: string
          sku: string
          title: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          attributes?: Json
          created_at?: string
          id?: string
          price_minor?: number | null
          product_id: string
          sku: string
          title?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          attributes?: Json
          created_at?: string
          id?: string
          price_minor?: number | null
          product_id?: string
          sku?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "mp_products"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_products: {
        Row: {
          brand: string | null
          category_id: string
          compare_at_price_minor: number | null
          condition: string
          created_at: string
          currency: string
          description: string
          id: string
          price_minor: number
          product_status: string
          slug: string
          store_id: string
          title: string
          updated_at: string
        }
        Insert: {
          brand?: string | null
          category_id: string
          compare_at_price_minor?: number | null
          condition?: string
          created_at?: string
          currency: string
          description?: string
          id?: string
          price_minor: number
          product_status?: string
          slug: string
          store_id: string
          title: string
          updated_at?: string
        }
        Update: {
          brand?: string | null
          category_id?: string
          compare_at_price_minor?: number | null
          condition?: string
          created_at?: string
          currency?: string
          description?: string
          id?: string
          price_minor?: number
          product_status?: string
          slug?: string
          store_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "mp_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_products_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "mp_stores"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_refunds: {
        Row: {
          amount_minor: number
          commission_minor: number
          created_at: string
          currency: string
          id: string
          idempotency_key: string
          order_id: string
          order_item_id: string | null
          payment_attempt_id: string
          provider_reference: string | null
          reason_code: string
          return_request_id: string | null
          seller_net_minor: number
          seller_order_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          amount_minor: number
          commission_minor?: number
          created_at?: string
          currency: string
          id?: string
          idempotency_key: string
          order_id: string
          order_item_id?: string | null
          payment_attempt_id: string
          provider_reference?: string | null
          reason_code: string
          return_request_id?: string | null
          seller_net_minor?: number
          seller_order_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_minor?: number
          commission_minor?: number
          created_at?: string
          currency?: string
          id?: string
          idempotency_key?: string
          order_id?: string
          order_item_id?: string | null
          payment_attempt_id?: string
          provider_reference?: string | null
          reason_code?: string
          return_request_id?: string | null
          seller_net_minor?: number
          seller_order_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_refunds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "mp_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_refunds_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "mp_order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_refunds_payment_attempt_id_fkey"
            columns: ["payment_attempt_id"]
            isOneToOne: false
            referencedRelation: "mp_payment_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_refunds_return_request_id_fkey"
            columns: ["return_request_id"]
            isOneToOne: false
            referencedRelation: "mp_return_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_refunds_seller_order_id_fkey"
            columns: ["seller_order_id"]
            isOneToOne: false
            referencedRelation: "mp_seller_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_return_requests: {
        Row: {
          admin_notes: string | null
          buyer_message: string
          buyer_user_id: string | null
          created_at: string
          id: string
          order_id: string
          order_item_id: string | null
          reason_code: string
          requested_quantity: number
          resolution: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          seller_order_id: string
          status: string
          updated_at: string
        }
        Insert: {
          admin_notes?: string | null
          buyer_message?: string
          buyer_user_id?: string | null
          created_at?: string
          id?: string
          order_id: string
          order_item_id?: string | null
          reason_code: string
          requested_quantity?: number
          resolution?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          seller_order_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          buyer_message?: string
          buyer_user_id?: string | null
          created_at?: string
          id?: string
          order_id?: string
          order_item_id?: string | null
          reason_code?: string
          requested_quantity?: number
          resolution?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          seller_order_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_return_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "mp_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_return_requests_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "mp_order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_return_requests_seller_order_id_fkey"
            columns: ["seller_order_id"]
            isOneToOne: false
            referencedRelation: "mp_seller_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_seller_accounts: {
        Row: {
          country_code: string
          created_at: string
          display_name: string
          id: string
          legal_name: string | null
          owner_user_id: string
          seller_kind: string
          status: string
          updated_at: string
          verification_status: string
        }
        Insert: {
          country_code: string
          created_at?: string
          display_name: string
          id?: string
          legal_name?: string | null
          owner_user_id: string
          seller_kind: string
          status?: string
          updated_at?: string
          verification_status?: string
        }
        Update: {
          country_code?: string
          created_at?: string
          display_name?: string
          id?: string
          legal_name?: string | null
          owner_user_id?: string
          seller_kind?: string
          status?: string
          updated_at?: string
          verification_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_seller_accounts_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "mp_countries"
            referencedColumns: ["country_code"]
          },
        ]
      }
      mp_seller_applications: {
        Row: {
          country_code: string
          created_at: string
          description: string | null
          display_name: string
          id: string
          legal_name: string | null
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          seller_kind: string
          status: string
          store_name: string
          store_slug: string
          updated_at: string
          user_id: string
        }
        Insert: {
          country_code: string
          created_at?: string
          description?: string | null
          display_name: string
          id?: string
          legal_name?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          seller_kind: string
          status?: string
          store_name: string
          store_slug: string
          updated_at?: string
          user_id: string
        }
        Update: {
          country_code?: string
          created_at?: string
          description?: string | null
          display_name?: string
          id?: string
          legal_name?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          seller_kind?: string
          status?: string
          store_name?: string
          store_slug?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_seller_applications_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "mp_countries"
            referencedColumns: ["country_code"]
          },
        ]
      }
      mp_seller_orders: {
        Row: {
          commission_minor: number
          created_at: string
          currency: string
          id: string
          order_id: string
          seller_account_id: string
          seller_net_minor: number
          shipping_minor: number
          status: string
          store_id: string
          subtotal_minor: number
          updated_at: string
        }
        Insert: {
          commission_minor?: number
          created_at?: string
          currency: string
          id?: string
          order_id: string
          seller_account_id: string
          seller_net_minor?: number
          shipping_minor?: number
          status?: string
          store_id: string
          subtotal_minor: number
          updated_at?: string
        }
        Update: {
          commission_minor?: number
          created_at?: string
          currency?: string
          id?: string
          order_id?: string
          seller_account_id?: string
          seller_net_minor?: number
          shipping_minor?: number
          status?: string
          store_id?: string
          subtotal_minor?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_seller_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "mp_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_seller_orders_seller_account_id_fkey"
            columns: ["seller_account_id"]
            isOneToOne: false
            referencedRelation: "mp_seller_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_seller_orders_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "mp_stores"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_seller_payouts: {
        Row: {
          amount_minor: number
          created_at: string
          currency: string
          failure_reason: string | null
          id: string
          idempotency_key: string
          metadata: Json
          payout_method: string
          payout_reference: string | null
          processed_at: string | null
          processed_by: string | null
          requested_at: string
          seller_account_id: string
          status: string
          updated_at: string
        }
        Insert: {
          amount_minor: number
          created_at?: string
          currency: string
          failure_reason?: string | null
          id?: string
          idempotency_key: string
          metadata?: Json
          payout_method: string
          payout_reference?: string | null
          processed_at?: string | null
          processed_by?: string | null
          requested_at?: string
          seller_account_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount_minor?: number
          created_at?: string
          currency?: string
          failure_reason?: string | null
          id?: string
          idempotency_key?: string
          metadata?: Json
          payout_method?: string
          payout_reference?: string | null
          processed_at?: string | null
          processed_by?: string | null
          requested_at?: string
          seller_account_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_seller_payouts_seller_account_id_fkey"
            columns: ["seller_account_id"]
            isOneToOne: false
            referencedRelation: "mp_seller_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_shipment_events: {
        Row: {
          created_at: string
          event_at: string
          event_code: string
          event_label: string
          id: string
          location: string | null
          payload: Json
          shipment_id: string
          source: string
        }
        Insert: {
          created_at?: string
          event_at: string
          event_code: string
          event_label: string
          id?: string
          location?: string | null
          payload?: Json
          shipment_id: string
          source: string
        }
        Update: {
          created_at?: string
          event_at?: string
          event_code?: string
          event_label?: string
          id?: string
          location?: string | null
          payload?: Json
          shipment_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_shipment_events_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "mp_shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_shipments: {
        Row: {
          carrier_code: string | null
          created_at: string
          delivered_at: string | null
          id: string
          management_mode: string
          seller_order_id: string
          shipped_at: string | null
          status: string
          tracking_number: string | null
          tracking_url: string | null
          updated_at: string
        }
        Insert: {
          carrier_code?: string | null
          created_at?: string
          delivered_at?: string | null
          id?: string
          management_mode: string
          seller_order_id: string
          shipped_at?: string | null
          status?: string
          tracking_number?: string | null
          tracking_url?: string | null
          updated_at?: string
        }
        Update: {
          carrier_code?: string | null
          created_at?: string
          delivered_at?: string | null
          id?: string
          management_mode?: string
          seller_order_id?: string
          shipped_at?: string | null
          status?: string
          tracking_number?: string | null
          tracking_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_shipments_seller_order_id_fkey"
            columns: ["seller_order_id"]
            isOneToOne: false
            referencedRelation: "mp_seller_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_shipping_rates: {
        Row: {
          active: boolean
          created_at: string
          currency: string
          delivery_max_days: number
          delivery_min_days: number
          destination_country_code: string
          id: string
          price_minor: number
          store_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          currency: string
          delivery_max_days?: number
          delivery_min_days?: number
          destination_country_code: string
          id?: string
          price_minor: number
          store_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          currency?: string
          delivery_max_days?: number
          delivery_min_days?: number
          destination_country_code?: string
          id?: string
          price_minor?: number
          store_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_shipping_rates_destination_country_code_fkey"
            columns: ["destination_country_code"]
            isOneToOne: false
            referencedRelation: "mp_countries"
            referencedColumns: ["country_code"]
          },
          {
            foreignKeyName: "mp_shipping_rates_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "mp_stores"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_stores: {
        Row: {
          banner_object_key: string | null
          country_code: string
          created_at: string
          description: string | null
          id: string
          logo_object_key: string | null
          name: string
          seller_account_id: string
          slug: string
          status: string
          updated_at: string
        }
        Insert: {
          banner_object_key?: string | null
          country_code: string
          created_at?: string
          description?: string | null
          id?: string
          logo_object_key?: string | null
          name: string
          seller_account_id: string
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          banner_object_key?: string | null
          country_code?: string
          created_at?: string
          description?: string | null
          id?: string
          logo_object_key?: string | null
          name?: string
          seller_account_id?: string
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_stores_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "mp_countries"
            referencedColumns: ["country_code"]
          },
          {
            foreignKeyName: "mp_stores_seller_account_id_fkey"
            columns: ["seller_account_id"]
            isOneToOne: false
            referencedRelation: "mp_seller_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          email_enabled: boolean
          in_app_enabled: boolean
          push_enabled: boolean
          tenant_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          email_enabled?: boolean
          in_app_enabled?: boolean
          push_enabled?: boolean
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          email_enabled?: boolean
          in_app_enabled?: boolean
          push_enabled?: boolean
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_system_config: {
        Row: {
          dispatch_token: string
          id: boolean
          updated_at: string
          vapid_private_key: string | null
          vapid_public_key: string | null
        }
        Insert: {
          dispatch_token?: string
          id?: boolean
          updated_at?: string
          vapid_private_key?: string | null
          vapid_public_key?: string | null
        }
        Update: {
          dispatch_token?: string
          id?: boolean
          updated_at?: string
          vapid_private_key?: string | null
          vapid_public_key?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          action_url: string
          body: string
          created_at: string
          dispatch_error: string | null
          email_attempts: number
          email_sent_at: string | null
          entity_id: string | null
          entity_type: string | null
          event_key: string
          id: string
          last_dispatch_at: string | null
          push_attempts: number
          push_sent_at: string | null
          read_at: string | null
          recipient_email: string | null
          recipient_name: string | null
          tenant_id: string
          title: string
          user_id: string | null
        }
        Insert: {
          action_url: string
          body: string
          created_at?: string
          dispatch_error?: string | null
          email_attempts?: number
          email_sent_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          event_key: string
          id?: string
          last_dispatch_at?: string | null
          push_attempts?: number
          push_sent_at?: string | null
          read_at?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          tenant_id: string
          title: string
          user_id?: string | null
        }
        Update: {
          action_url?: string
          body?: string
          created_at?: string
          dispatch_error?: string | null
          email_attempts?: number
          email_sent_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          event_key?: string
          id?: string
          last_dispatch_at?: string | null
          push_attempts?: number
          push_sent_at?: string | null
          read_at?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          tenant_id?: string
          title?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_push_subscriptions: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          order_id: string
          subscription: Json
          tenant_id: string
        }
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          order_id: string
          subscription: Json
          tenant_id: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          order_id?: string
          subscription?: Json
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_push_subscriptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_push_subscriptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          commission_amount: number | null
          commission_rate: number | null
          created_at: string
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          delivery_address: string | null
          delivery_fee: number
          delivery_quote_id: string | null
          delivery_snapshot: Json | null
          dest_lat: number | null
          dest_lng: number | null
          discount: number
          driver_id: string | null
          driver_lat: number | null
          driver_lng: number | null
          driver_path: Json
          driver_updated_at: string | null
          id: string
          items: Json
          manual_payment_notified_at: string | null
          net_amount: number | null
          notes: string | null
          number: number
          payment_flow: string
          payment_method: string | null
          payment_mode: string | null
          payment_reference: string | null
          payment_status: string
          promo_code: string | null
          source: string
          status: string
          subtotal: number
          table_label: string | null
          tenant_id: string
          total: number
          tracking_token: string
          type: string
          updated_at: string
          zone_id: string | null
        }
        Insert: {
          commission_amount?: number | null
          commission_rate?: number | null
          created_at?: string
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          delivery_address?: string | null
          delivery_fee?: number
          delivery_quote_id?: string | null
          delivery_snapshot?: Json | null
          dest_lat?: number | null
          dest_lng?: number | null
          discount?: number
          driver_id?: string | null
          driver_lat?: number | null
          driver_lng?: number | null
          driver_path?: Json
          driver_updated_at?: string | null
          id?: string
          items?: Json
          manual_payment_notified_at?: string | null
          net_amount?: number | null
          notes?: string | null
          number: number
          payment_flow?: string
          payment_method?: string | null
          payment_mode?: string | null
          payment_reference?: string | null
          payment_status?: string
          promo_code?: string | null
          source?: string
          status?: string
          subtotal?: number
          table_label?: string | null
          tenant_id: string
          total?: number
          tracking_token?: string
          type: string
          updated_at?: string
          zone_id?: string | null
        }
        Update: {
          commission_amount?: number | null
          commission_rate?: number | null
          created_at?: string
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          delivery_address?: string | null
          delivery_fee?: number
          delivery_quote_id?: string | null
          delivery_snapshot?: Json | null
          dest_lat?: number | null
          dest_lng?: number | null
          discount?: number
          driver_id?: string | null
          driver_lat?: number | null
          driver_lng?: number | null
          driver_path?: Json
          driver_updated_at?: string | null
          id?: string
          items?: Json
          manual_payment_notified_at?: string | null
          net_amount?: number | null
          notes?: string | null
          number?: number
          payment_flow?: string
          payment_method?: string | null
          payment_mode?: string | null
          payment_reference?: string | null
          payment_status?: string
          promo_code?: string | null
          source?: string
          status?: string
          subtotal?: number
          table_label?: string | null
          tenant_id?: string
          total?: number
          tracking_token?: string
          type?: string
          updated_at?: string
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_delivery_quote_id_fkey"
            columns: ["delivery_quote_id"]
            isOneToOne: false
            referencedRelation: "delivery_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "delivery_zones"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_commissions: {
        Row: {
          amount: number
          commission_rate: number
          created_at: string
          currency: string
          eligible_at: string | null
          gross_amount: number
          id: string
          metadata: Json
          paid_at: string | null
          partner_id: string
          payment_event_key: string | null
          payment_provider: string | null
          payment_reference: string | null
          payout_id: string | null
          referral_id: string | null
          status: string
        }
        Insert: {
          amount: number
          commission_rate: number
          created_at?: string
          currency?: string
          eligible_at?: string | null
          gross_amount: number
          id?: string
          metadata?: Json
          paid_at?: string | null
          partner_id: string
          payment_event_key?: string | null
          payment_provider?: string | null
          payment_reference?: string | null
          payout_id?: string | null
          referral_id?: string | null
          status?: string
        }
        Update: {
          amount?: number
          commission_rate?: number
          created_at?: string
          currency?: string
          eligible_at?: string | null
          gross_amount?: number
          id?: string
          metadata?: Json
          paid_at?: string | null
          partner_id?: string
          payment_event_key?: string | null
          payment_provider?: string | null
          payment_reference?: string | null
          payout_id?: string | null
          referral_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_commissions_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partner_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_commissions_payout_fk"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "partner_payout_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_commissions_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "partner_referrals"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_payout_requests: {
        Row: {
          admin_note: string | null
          amount: number
          created_at: string
          currency: string
          destination_snapshot: Json
          id: string
          method: string
          paid_at: string | null
          partner_id: string
          payment_reference: string | null
          requested_at: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        Insert: {
          admin_note?: string | null
          amount: number
          created_at?: string
          currency?: string
          destination_snapshot?: Json
          id?: string
          method: string
          paid_at?: string | null
          partner_id: string
          payment_reference?: string | null
          requested_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          admin_note?: string | null
          amount?: number
          created_at?: string
          currency?: string
          destination_snapshot?: Json
          id?: string
          method?: string
          paid_at?: string | null
          partner_id?: string
          payment_reference?: string | null
          requested_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_payout_requests_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partner_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_profiles: {
        Row: {
          code: string
          commission_months: number
          commission_rate: number
          contact_email: string
          created_at: string
          display_name: string
          id: string
          minimum_payout: number
          partner_type: string
          payout_currency: string
          payout_details: Json
          payout_method: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          code: string
          commission_months?: number
          commission_rate?: number
          contact_email: string
          created_at?: string
          display_name: string
          id?: string
          minimum_payout?: number
          partner_type?: string
          payout_currency?: string
          payout_details?: Json
          payout_method?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          code?: string
          commission_months?: number
          commission_rate?: number
          contact_email?: string
          created_at?: string
          display_name?: string
          id?: string
          minimum_payout?: number
          partner_type?: string
          payout_currency?: string
          payout_details?: Json
          payout_method?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      partner_program_settings: {
        Row: {
          commercial_commission_rate: number
          commission_months: number
          default_commission_rate: number
          id: boolean
          minimum_payout: number
          program_enabled: boolean
          referral_reward_type: string
          updated_at: string
        }
        Insert: {
          commercial_commission_rate?: number
          commission_months?: number
          default_commission_rate?: number
          id?: boolean
          minimum_payout?: number
          program_enabled?: boolean
          referral_reward_type?: string
          updated_at?: string
        }
        Update: {
          commercial_commission_rate?: number
          commission_months?: number
          default_commission_rate?: number
          id?: boolean
          minimum_payout?: number
          program_enabled?: boolean
          referral_reward_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      partner_referrals: {
        Row: {
          attribution_metadata: Json
          converted_at: string | null
          created_at: string
          first_seen_at: string
          id: string
          partner_id: string
          referral_code: string
          referred_user_id: string | null
          registered_at: string | null
          status: string
          tenant_id: string | null
        }
        Insert: {
          attribution_metadata?: Json
          converted_at?: string | null
          created_at?: string
          first_seen_at?: string
          id?: string
          partner_id: string
          referral_code: string
          referred_user_id?: string | null
          registered_at?: string | null
          status?: string
          tenant_id?: string | null
        }
        Update: {
          attribution_metadata?: Json
          converted_at?: string | null
          created_at?: string
          first_seen_at?: string
          id?: string
          partner_id?: string
          referral_code?: string
          referred_user_id?: string | null
          registered_at?: string | null
          status?: string
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_referrals_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partner_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_referrals_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_attempts: {
        Row: {
          finished_at: string | null
          id: string
          provider_id: string
          provider_reference: string | null
          request_metadata: Json
          response_metadata: Json
          started_at: string
          status: string
          transaction_id: string
        }
        Insert: {
          finished_at?: string | null
          id?: string
          provider_id: string
          provider_reference?: string | null
          request_metadata?: Json
          response_metadata?: Json
          started_at?: string
          status?: string
          transaction_id: string
        }
        Update: {
          finished_at?: string | null
          id?: string
          provider_id?: string
          provider_reference?: string | null
          request_metadata?: Json
          response_metadata?: Json
          started_at?: string
          status?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_attempts_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_attempts_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "payment_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: unknown
          new_value: Json | null
          old_value: Json | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: unknown
          new_value?: Json | null
          old_value?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: unknown
          new_value?: Json | null
          old_value?: Json | null
        }
        Relationships: []
      }
      payment_countries: {
        Row: {
          checked_at: string | null
          coverage_notes: string | null
          coverage_status: string
          currency: string
          enabled: boolean
          id: string
          merchant_country: string
          merchant_eligibility_status: string
          payer_country: string
          payer_eligibility_status: string
          provider_id: string
          settlement_country: string | null
          settlement_status: string
          source_url: string | null
        }
        Insert: {
          checked_at?: string | null
          coverage_notes?: string | null
          coverage_status?: string
          currency: string
          enabled?: boolean
          id?: string
          merchant_country: string
          merchant_eligibility_status?: string
          payer_country: string
          payer_eligibility_status?: string
          provider_id: string
          settlement_country?: string | null
          settlement_status?: string
          source_url?: string | null
        }
        Update: {
          checked_at?: string | null
          coverage_notes?: string | null
          coverage_status?: string
          currency?: string
          enabled?: boolean
          id?: string
          merchant_country?: string
          merchant_eligibility_status?: string
          payer_country?: string
          payer_eligibility_status?: string
          provider_id?: string
          settlement_country?: string | null
          settlement_status?: string
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_countries_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_country_catalog: {
        Row: {
          active: boolean
          checked_at: string
          country_code: string
          country_name: string
          currency: string
          region: string
          source_url: string | null
        }
        Insert: {
          active?: boolean
          checked_at?: string
          country_code: string
          country_name: string
          currency: string
          region: string
          source_url?: string | null
        }
        Update: {
          active?: boolean
          checked_at?: string
          country_code?: string
          country_name?: string
          currency?: string
          region?: string
          source_url?: string | null
        }
        Relationships: []
      }
      payment_events: {
        Row: {
          created_at: string
          id: string
          payload: Json
          type: string
        }
        Insert: {
          created_at?: string
          id: string
          payload: Json
          type: string
        }
        Update: {
          created_at?: string
          id?: string
          payload?: Json
          type?: string
        }
        Relationships: []
      }
      payment_fees: {
        Row: {
          country_code: string | null
          currency: string
          effective_from: string
          effective_to: string | null
          fee_payer: string
          id: string
          method_id: string | null
          platform_fee_fixed: number
          platform_fee_rate: number
          provider_fee_fixed: number
          provider_fee_rate: number
          provider_id: string | null
        }
        Insert: {
          country_code?: string | null
          currency: string
          effective_from?: string
          effective_to?: string | null
          fee_payer?: string
          id?: string
          method_id?: string | null
          platform_fee_fixed?: number
          platform_fee_rate?: number
          provider_fee_fixed?: number
          provider_fee_rate?: number
          provider_id?: string | null
        }
        Update: {
          country_code?: string | null
          currency?: string
          effective_from?: string
          effective_to?: string | null
          fee_payer?: string
          id?: string
          method_id?: string | null
          platform_fee_fixed?: number
          platform_fee_rate?: number
          provider_fee_fixed?: number
          provider_fee_rate?: number
          provider_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_fees_method_id_fkey"
            columns: ["method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_fees_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_methods: {
        Row: {
          brand: string | null
          category: string
          enabled: boolean
          id: string
          label: string
        }
        Insert: {
          brand?: string | null
          category: string
          enabled?: boolean
          id: string
          label: string
        }
        Update: {
          brand?: string | null
          category?: string
          enabled?: boolean
          id?: string
          label?: string
        }
        Relationships: []
      }
      payment_provider_country_capabilities: {
        Row: {
          capability_type: string
          checked_at: string
          country_code: string | null
          coverage_status: string
          currency: string | null
          enabled: boolean
          id: string
          method_id: string | null
          notes: string | null
          provider_id: string
          source_url: string | null
        }
        Insert: {
          capability_type: string
          checked_at?: string
          country_code?: string | null
          coverage_status?: string
          currency?: string | null
          enabled?: boolean
          id?: string
          method_id?: string | null
          notes?: string | null
          provider_id: string
          source_url?: string | null
        }
        Update: {
          capability_type?: string
          checked_at?: string
          country_code?: string | null
          coverage_status?: string
          currency?: string | null
          enabled?: boolean
          id?: string
          method_id?: string | null
          notes?: string | null
          provider_id?: string
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_provider_country_capabilities_method_id_fkey"
            columns: ["method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_provider_country_capabilities_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_providers: {
        Row: {
          account_status: string
          api_status: string
          enabled: boolean
          environment: string
          id: string
          last_checked_at: string | null
          last_error: string | null
          maintenance: boolean
          updated_at: string
          webhook_url: string | null
        }
        Insert: {
          account_status?: string
          api_status?: string
          enabled?: boolean
          environment?: string
          id: string
          last_checked_at?: string | null
          last_error?: string | null
          maintenance?: boolean
          updated_at?: string
          webhook_url?: string | null
        }
        Update: {
          account_status?: string
          api_status?: string
          enabled?: boolean
          environment?: string
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          maintenance?: boolean
          updated_at?: string
          webhook_url?: string | null
        }
        Relationships: []
      }
      payment_refunds: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          provider_id: string
          provider_reference: string | null
          reason: string | null
          status: string
          transaction_id: string
          updated_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency: string
          id?: string
          provider_id: string
          provider_reference?: string | null
          reason?: string | null
          status?: string
          transaction_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          provider_id?: string
          provider_reference?: string | null
          reason?: string | null
          status?: string
          transaction_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_refunds_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_refunds_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "payment_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_routing_rules: {
        Row: {
          created_at: string
          currency: string | null
          enabled: boolean
          id: string
          merchant_country: string
          method_id: string | null
          payer_country: string
          provider_order: string[]
          purpose: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          currency?: string | null
          enabled?: boolean
          id?: string
          merchant_country: string
          method_id?: string | null
          payer_country: string
          provider_order?: string[]
          purpose: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string | null
          enabled?: boolean
          id?: string
          merchant_country?: string
          method_id?: string | null
          payer_country?: string
          provider_order?: string[]
          purpose?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_routing_rules_method_id_fkey"
            columns: ["method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_transactions: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          idempotency_key: string
          merchant_country: string
          metadata: Json
          method_id: string | null
          owner_type: string
          payer_country: string
          platform_fee: number
          provider_fee: number
          provider_id: string
          provider_reference: string | null
          purpose: string
          settlement_country: string | null
          status: string
          tenant_id: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency: string
          id?: string
          idempotency_key: string
          merchant_country: string
          metadata?: Json
          method_id?: string | null
          owner_type: string
          payer_country: string
          platform_fee?: number
          provider_fee?: number
          provider_id: string
          provider_reference?: string | null
          purpose: string
          settlement_country?: string | null
          status?: string
          tenant_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          idempotency_key?: string
          merchant_country?: string
          metadata?: Json
          method_id?: string | null
          owner_type?: string
          payer_country?: string
          platform_fee?: number
          provider_fee?: number
          provider_id?: string
          provider_reference?: string | null
          purpose?: string
          settlement_country?: string | null
          status?: string
          tenant_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_transactions_method_id_fkey"
            columns: ["method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_transactions_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_transactions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_webhook_events: {
        Row: {
          event_reference: string
          event_type: string
          id: string
          payload: Json
          processed_at: string | null
          processing_status: string
          provider_id: string
          received_at: string
          signature_valid: boolean
        }
        Insert: {
          event_reference: string
          event_type: string
          id?: string
          payload?: Json
          processed_at?: string | null
          processing_status?: string
          provider_id: string
          received_at?: string
          signature_valid?: boolean
        }
        Update: {
          event_reference?: string
          event_type?: string
          id?: string
          payload?: Json
          processed_at?: string | null
          processing_status?: string
          provider_id?: string
          received_at?: string
          signature_valid?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "payment_webhook_events_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      payout_requests: {
        Row: {
          amount: number
          bank_iban: string | null
          bank_name: string | null
          created_at: string
          created_by: string | null
          currency: string
          id: string
          method: string
          processed_at: string | null
          recipient_name: string
          recipient_operator: string | null
          recipient_phone: string | null
          reference: string | null
          rejection_reason: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          amount: number
          bank_iban?: string | null
          bank_name?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          method: string
          processed_at?: string | null
          recipient_name: string
          recipient_operator?: string | null
          recipient_phone?: string | null
          reference?: string | null
          rejection_reason?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          bank_iban?: string | null
          bank_name?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          method?: string
          processed_at?: string | null
          recipient_name?: string
          recipient_operator?: string | null
          recipient_phone?: string | null
          reference?: string | null
          rejection_reason?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payout_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_prices: {
        Row: {
          currency: string
          monthly: number
          plan_code: string
          region: string
          yearly: number
        }
        Insert: {
          currency: string
          monthly?: number
          plan_code: string
          region: string
          yearly?: number
        }
        Update: {
          currency?: string
          monthly?: number
          plan_code?: string
          region?: string
          yearly?: number
        }
        Relationships: [
          {
            foreignKeyName: "plan_prices_plan_code_fkey"
            columns: ["plan_code"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["code"]
          },
        ]
      }
      plans: {
        Row: {
          code: string
          currency: string
          features: Json
          name: string
          price_monthly: number
          price_yearly: number
          sort: number
        }
        Insert: {
          code: string
          currency?: string
          features?: Json
          name: string
          price_monthly?: number
          price_yearly?: number
          sort?: number
        }
        Update: {
          code?: string
          currency?: string
          features?: Json
          name?: string
          price_monthly?: number
          price_yearly?: number
          sort?: number
        }
        Relationships: []
      }
      platform_audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: Json
          id: number
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: Json
          id?: never
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: Json
          id?: never
        }
        Relationships: []
      }
      platform_brand_authorization_requests: {
        Row: {
          authorized_domains: string[]
          brand_name: string
          created_at: string
          decision_note: string | null
          details: string
          id: string
          proof_url: string | null
          relationship_type: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_by: string | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          authorized_domains?: string[]
          brand_name: string
          created_at?: string
          decision_note?: string | null
          details: string
          id?: string
          proof_url?: string | null
          relationship_type: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_by?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          authorized_domains?: string[]
          brand_name?: string
          created_at?: string
          decision_note?: string | null
          details?: string
          id?: string
          proof_url?: string | null
          relationship_type?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_by?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_brand_authorization_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_customer_email_conversations: {
        Row: {
          conversation_type: string
          created_at: string
          created_by: string | null
          customer_email: string
          customer_name: string
          department: string
          id: string
          last_message_at: string
          last_message_preview: string | null
          mailbox_address: string
          status: string
          subject: string
          updated_at: string
        }
        Insert: {
          conversation_type?: string
          created_at?: string
          created_by?: string | null
          customer_email: string
          customer_name?: string
          department?: string
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          mailbox_address?: string
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          conversation_type?: string
          created_at?: string
          created_by?: string | null
          customer_email?: string
          customer_name?: string
          department?: string
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          mailbox_address?: string
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_customer_email_messages: {
        Row: {
          attachments: Json
          body_html: string
          body_text: string
          conversation_id: string
          created_at: string
          delivery_error: string | null
          delivery_status: string
          id: string
          provider_message_id: string | null
          sender_avatar_url: string | null
          sender_id: string | null
          sender_name: string
          sender_signature: string | null
          sender_signoff: string | null
          sender_title: string | null
          sender_type: string
        }
        Insert: {
          attachments?: Json
          body_html?: string
          body_text?: string
          conversation_id: string
          created_at?: string
          delivery_error?: string | null
          delivery_status?: string
          id?: string
          provider_message_id?: string | null
          sender_avatar_url?: string | null
          sender_id?: string | null
          sender_name: string
          sender_signature?: string | null
          sender_signoff?: string | null
          sender_title?: string | null
          sender_type: string
        }
        Update: {
          attachments?: Json
          body_html?: string
          body_text?: string
          conversation_id?: string
          created_at?: string
          delivery_error?: string | null
          delivery_status?: string
          id?: string
          provider_message_id?: string | null
          sender_avatar_url?: string | null
          sender_id?: string | null
          sender_name?: string
          sender_signature?: string | null
          sender_signoff?: string | null
          sender_title?: string | null
          sender_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_customer_email_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "platform_customer_email_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_departments: {
        Row: {
          active: boolean
          code: string
          created_at: string
          description: string
          head_user_id: string | null
          name: string
          parent_name: string | null
          sla_hours: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          description?: string
          head_user_id?: string | null
          name: string
          parent_name?: string | null
          sla_hours?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          description?: string
          head_user_id?: string | null
          name?: string
          parent_name?: string | null
          sla_hours?: number
          updated_at?: string
        }
        Relationships: []
      }
      platform_directorates: {
        Row: {
          active: boolean
          code: string
          created_at: string
          description: string
          head_user_id: string | null
          name: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          description?: string
          head_user_id?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          description?: string
          head_user_id?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_live_message_settings: {
        Row: {
          free_received_quota: number
          free_sent_quota: number
          id: boolean
          unit_price_fcfa: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          free_received_quota?: number
          free_sent_quota?: number
          id?: boolean
          unit_price_fcfa?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          free_received_quota?: number
          free_sent_quota?: number
          id?: boolean
          unit_price_fcfa?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      platform_notification_preferences: {
        Row: {
          email_enabled: boolean
          in_app_enabled: boolean
          push_enabled: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          email_enabled?: boolean
          in_app_enabled?: boolean
          push_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          email_enabled?: boolean
          in_app_enabled?: boolean
          push_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_notifications: {
        Row: {
          action_url: string
          body: string
          created_at: string
          dispatch_error: string | null
          email_attempts: number
          email_sent_at: string | null
          event_key: string
          id: string
          last_dispatch_at: string | null
          push_attempts: number
          push_sent_at: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        Insert: {
          action_url?: string
          body: string
          created_at?: string
          dispatch_error?: string | null
          email_attempts?: number
          email_sent_at?: string | null
          event_key: string
          id?: string
          last_dispatch_at?: string | null
          push_attempts?: number
          push_sent_at?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          action_url?: string
          body?: string
          created_at?: string
          dispatch_error?: string | null
          email_attempts?: number
          email_sent_at?: string | null
          event_key?: string
          id?: string
          last_dispatch_at?: string | null
          push_attempts?: number
          push_sent_at?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_push_subscriptions: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          subscription: Json
          user_id: string
        }
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          subscription: Json
          user_id: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          subscription?: Json
          user_id?: string
        }
        Relationships: []
      }
      platform_security_assignment_events: {
        Row: {
          actor_id: string | null
          case_id: string
          case_type: string
          created_at: string
          department: string | null
          id: string
          new_assignee: string | null
          note: string | null
          previous_assignee: string | null
        }
        Insert: {
          actor_id?: string | null
          case_id: string
          case_type: string
          created_at?: string
          department?: string | null
          id?: string
          new_assignee?: string | null
          note?: string | null
          previous_assignee?: string | null
        }
        Update: {
          actor_id?: string | null
          case_id?: string
          case_type?: string
          created_at?: string
          department?: string | null
          id?: string
          new_assignee?: string | null
          note?: string | null
          previous_assignee?: string | null
        }
        Relationships: []
      }
      platform_security_events: {
        Row: {
          assigned_department: string | null
          assigned_to: string | null
          assignment_updated_at: string | null
          body_excerpt: string | null
          created_at: string
          decision: string | null
          decision_note: string | null
          detection_rule: string
          evidence: Json
          id: string
          reasons: Json
          recipient: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          sender_identity: string | null
          severity: string
          source: string
          status: string
          subject: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          assigned_department?: string | null
          assigned_to?: string | null
          assignment_updated_at?: string | null
          body_excerpt?: string | null
          created_at?: string
          decision?: string | null
          decision_note?: string | null
          detection_rule: string
          evidence?: Json
          id?: string
          reasons?: Json
          recipient?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sender_identity?: string | null
          severity?: string
          source: string
          status?: string
          subject?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assigned_department?: string | null
          assigned_to?: string | null
          assignment_updated_at?: string | null
          body_excerpt?: string | null
          created_at?: string
          decision?: string | null
          decision_note?: string | null
          detection_rule?: string
          evidence?: Json
          id?: string
          reasons?: Json
          recipient?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sender_identity?: string | null
          severity?: string
          source?: string
          status?: string
          subject?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          email_brand_logo_url: string | null
          email_default_signoff: string
          email_default_title: string
          id: number
          maintenance: boolean
          maintenance_message: string | null
          payment_methods: Json
          theme_mode: string
          updated_at: string
        }
        Insert: {
          email_brand_logo_url?: string | null
          email_default_signoff?: string
          email_default_title?: string
          id?: number
          maintenance?: boolean
          maintenance_message?: string | null
          payment_methods?: Json
          theme_mode?: string
          updated_at?: string
        }
        Update: {
          email_brand_logo_url?: string | null
          email_default_signoff?: string
          email_default_title?: string
          id?: number
          maintenance?: boolean
          maintenance_message?: string | null
          payment_methods?: Json
          theme_mode?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_staff: {
        Row: {
          active: boolean
          created_at: string
          department: string
          departments: string[]
          display_name: string | null
          email_signoff: string | null
          email_title: string | null
          invited_at: string
          permissions: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          department: string
          departments?: string[]
          display_name?: string | null
          email_signoff?: string | null
          email_title?: string | null
          invited_at?: string
          permissions?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          department?: string
          departments?: string[]
          display_name?: string | null
          email_signoff?: string | null
          email_title?: string | null
          invited_at?: string
          permissions?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_staff_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          departments: string[]
          display_name: string
          email: string
          email_signoff: string | null
          email_title: string | null
          expires_at: string
          id: string
          invited_by: string
          token_hash: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          departments: string[]
          display_name: string
          email: string
          email_signoff?: string | null
          email_title?: string | null
          expires_at?: string
          id?: string
          invited_by: string
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          departments?: string[]
          display_name?: string
          email?: string
          email_signoff?: string | null
          email_title?: string | null
          expires_at?: string
          id?: string
          invited_by?: string
          token_hash?: string
        }
        Relationships: []
      }
      platform_work_items: {
        Row: {
          approval_required: boolean
          approved_by: string | null
          assigned_to: string | null
          category: string
          created_at: string
          created_by: string | null
          current_department: string
          description: string
          due_at: string | null
          escalation_level: number
          id: string
          priority: string
          reference_no: number
          resolution_note: string | null
          resolved_at: string | null
          status: string
          target_department: string | null
          title: string
          updated_at: string
        }
        Insert: {
          approval_required?: boolean
          approved_by?: string | null
          assigned_to?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          current_department: string
          description?: string
          due_at?: string | null
          escalation_level?: number
          id?: string
          priority?: string
          reference_no?: never
          resolution_note?: string | null
          resolved_at?: string | null
          status?: string
          target_department?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          approval_required?: boolean
          approved_by?: string | null
          assigned_to?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          current_department?: string
          description?: string
          due_at?: string | null
          escalation_level?: number
          id?: string
          priority?: string
          reference_no?: never
          resolution_note?: string | null
          resolved_at?: string | null
          status?: string
          target_department?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_work_items_current_department_fkey"
            columns: ["current_department"]
            isOneToOne: false
            referencedRelation: "platform_departments"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "platform_work_items_target_department_fkey"
            columns: ["target_department"]
            isOneToOne: false
            referencedRelation: "platform_departments"
            referencedColumns: ["code"]
          },
        ]
      }
      platform_workflow_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          from_assignee: string | null
          from_department: string | null
          id: string
          metadata: Json
          note: string
          to_assignee: string | null
          to_department: string | null
          work_item_id: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: string
          from_assignee?: string | null
          from_department?: string | null
          id?: string
          metadata?: Json
          note?: string
          to_assignee?: string | null
          to_department?: string | null
          work_item_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          from_assignee?: string | null
          from_department?: string | null
          id?: string
          metadata?: Json
          note?: string
          to_assignee?: string | null
          to_department?: string | null
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_workflow_events_from_department_fkey"
            columns: ["from_department"]
            isOneToOne: false
            referencedRelation: "platform_departments"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "platform_workflow_events_to_department_fkey"
            columns: ["to_department"]
            isOneToOne: false
            referencedRelation: "platform_departments"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "platform_workflow_events_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "platform_work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          id: string
          locale: string
        }
        Insert: {
          created_at?: string
          full_name?: string | null
          id: string
          locale?: string
        }
        Update: {
          created_at?: string
          full_name?: string | null
          id?: string
          locale?: string
        }
        Relationships: []
      }
      promo_codes: {
        Row: {
          active: boolean
          code: string
          id: string
          max_uses: number | null
          percent: number
          tenant_id: string
          uses: number
        }
        Insert: {
          active?: boolean
          code: string
          id?: string
          max_uses?: number | null
          percent: number
          tenant_id: string
          uses?: number
        }
        Update: {
          active?: boolean
          code?: string
          id?: string
          max_uses?: number | null
          percent?: number
          tenant_id?: string
          uses?: number
        }
        Relationships: [
          {
            foreignKeyName: "promo_codes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_payment_methods: {
        Row: {
          checked_at: string | null
          country_code: string
          coverage_status: string
          currency: string
          enabled: boolean
          id: string
          method_id: string
          provider_id: string
          source_url: string | null
        }
        Insert: {
          checked_at?: string | null
          country_code: string
          coverage_status?: string
          currency: string
          enabled?: boolean
          id?: string
          method_id: string
          provider_id: string
          source_url?: string | null
        }
        Update: {
          checked_at?: string | null
          country_code?: string
          coverage_status?: string
          currency?: string
          enabled?: boolean
          id?: string
          method_id?: string
          provider_id?: string
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "provider_payment_methods_method_id_fkey"
            columns: ["method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_payment_methods_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      public_chat_push_subscriptions: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          subscription: Json
          tenant_id: string
          visitor_id: string
        }
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          subscription: Json
          tenant_id: string
          visitor_id: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          subscription?: Json
          tenant_id?: string
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_chat_push_subscriptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_chat_push_subscriptions_visitor_id_fkey"
            columns: ["visitor_id"]
            isOneToOne: false
            referencedRelation: "tenant_chat_visitors"
            referencedColumns: ["id"]
          },
        ]
      }
      public_submission_rate_limits: {
        Row: {
          attempts: number
          bucket_key: string
          updated_at: string
          window_started_at: string
        }
        Insert: {
          attempts?: number
          bucket_key: string
          updated_at?: string
          window_started_at?: string
        }
        Update: {
          attempts?: number
          bucket_key?: string
          updated_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          subscription: Json
          tenant_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          subscription: Json
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          subscription?: Json
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      records: {
        Row: {
          amount: number | null
          created_at: string
          created_by: string | null
          data: Json
          id: string
          is_public: boolean
          kind: string
          starts_at: string | null
          status: string | null
          tenant_id: string
          title: string
          updated_at: string
        }
        Insert: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          data?: Json
          id?: string
          is_public?: boolean
          kind: string
          starts_at?: string | null
          status?: string | null
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          data?: Json
          id?: string
          is_public?: boolean
          kind?: string
          starts_at?: string | null
          status?: string | null
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "records_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      reservations: {
        Row: {
          created_at: string
          customer_name: string
          email: string | null
          id: string
          notes: string | null
          party_size: number
          phone: string | null
          starts_at: string
          status: string
          table_id: string | null
          tenant_id: string
        }
        Insert: {
          created_at?: string
          customer_name: string
          email?: string | null
          id?: string
          notes?: string | null
          party_size: number
          phone?: string | null
          starts_at: string
          status?: string
          table_id?: string | null
          tenant_id: string
        }
        Update: {
          created_at?: string
          customer_name?: string
          email?: string | null
          id?: string
          notes?: string | null
          party_size?: number
          phone?: string | null
          starts_at?: string
          status?: string
          table_id?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservations_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "dining_tables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_cash_movements: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          description: string
          id: string
          kind: string
          method: string
          order_id: string | null
          shift_id: string
          tenant_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          kind: string
          method: string
          order_id?: string | null
          shift_id: string
          tenant_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          kind?: string
          method?: string
          order_id?: string | null
          shift_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_cash_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "restaurant_cash_movements_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "restaurant_cash_shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "restaurant_cash_movements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_cash_shifts: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          closing_cash: number | null
          difference: number | null
          expected_cash: number | null
          id: string
          notes: string | null
          opened_at: string
          opened_by: string | null
          opening_cash: number
          status: string
          tenant_id: string
        }
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          closing_cash?: number | null
          difference?: number | null
          expected_cash?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opened_by?: string | null
          opening_cash: number
          status?: string
          tenant_id: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          closing_cash?: number | null
          difference?: number | null
          expected_cash?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opened_by?: string | null
          opening_cash?: number
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_cash_shifts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_ingredient_movements: {
        Row: {
          created_at: string
          created_by: string | null
          direction: string
          id: string
          ingredient_id: string
          quantity: number
          reason: string
          reference: string | null
          tenant_id: string
          unit_cost: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          direction: string
          id?: string
          ingredient_id: string
          quantity: number
          reason: string
          reference?: string | null
          tenant_id: string
          unit_cost?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          direction?: string
          id?: string
          ingredient_id?: string
          quantity?: number
          reason?: string
          reference?: string | null
          tenant_id?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_ingredient_movements_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "restaurant_ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "restaurant_ingredient_movements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_ingredients: {
        Row: {
          active: boolean
          created_at: string
          id: string
          min_stock_quantity: number
          name: string
          stock_quantity: number
          supplier: string | null
          tenant_id: string
          unit: string
          unit_cost: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          min_stock_quantity?: number
          name: string
          stock_quantity?: number
          supplier?: string | null
          tenant_id: string
          unit: string
          unit_cost?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          min_stock_quantity?: number
          name?: string
          stock_quantity?: number
          supplier?: string | null
          tenant_id?: string
          unit?: string
          unit_cost?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_ingredients_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_order_consumptions: {
        Row: {
          consumed_at: string
          order_id: string
          prepared_at: string | null
          released_at: string | null
          tenant_id: string
        }
        Insert: {
          consumed_at?: string
          order_id: string
          prepared_at?: string | null
          released_at?: string | null
          tenant_id: string
        }
        Update: {
          consumed_at?: string
          order_id?: string
          prepared_at?: string | null
          released_at?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_order_consumptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "restaurant_order_consumptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_recipe_lines: {
        Row: {
          created_at: string
          id: string
          ingredient_id: string
          quantity: number
          recipe_id: string
          tenant_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          ingredient_id: string
          quantity: number
          recipe_id: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          ingredient_id?: string
          quantity?: number
          recipe_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_recipe_lines_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "restaurant_ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "restaurant_recipe_lines_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "restaurant_recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "restaurant_recipe_lines_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_recipes: {
        Row: {
          created_at: string
          id: string
          instructions: string
          menu_item_id: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          instructions?: string
          menu_item_id: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          instructions?: string
          menu_item_id?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_recipes_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "restaurant_recipes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_reservation_rate_limits: {
        Row: {
          phone_hash: string
          request_count: number
          tenant_id: string
          window_started_at: string
        }
        Insert: {
          phone_hash: string
          request_count?: number
          tenant_id: string
          window_started_at?: string
        }
        Update: {
          phone_hash?: string
          request_count?: number
          tenant_id?: string
          window_started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_reservation_rate_limits_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      review_submission_rate_limits: {
        Row: {
          fingerprint: string
          request_count: number
          tenant_id: string
          window_started_at: string
        }
        Insert: {
          fingerprint: string
          request_count?: number
          tenant_id: string
          window_started_at?: string
        }
        Update: {
          fingerprint?: string
          request_count?: number
          tenant_id?: string
          window_started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_submission_rate_limits_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          approved: boolean
          author: string
          comment: string | null
          created_at: string
          id: string
          rating: number
          tenant_id: string
        }
        Insert: {
          approved?: boolean
          author: string
          comment?: string | null
          created_at?: string
          id?: string
          rating: number
          tenant_id: string
        }
        Update: {
          approved?: boolean
          author?: string
          comment?: string | null
          created_at?: string
          id?: string
          rating?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permission: string
          role: string
          sector: string
        }
        Insert: {
          permission: string
          role: string
          sector: string
        }
        Update: {
          permission?: string
          role?: string
          sector?: string
        }
        Relationships: []
      }
      school_academic_years: {
        Row: {
          closed_at: string | null
          created_at: string
          created_by: string | null
          ends_on: string
          id: string
          name: string
          starts_on: string
          status: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          ends_on: string
          id?: string
          name: string
          starts_on: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          ends_on?: string
          id?: string
          name?: string
          starts_on?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_academic_years_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_cafeteria_orders: {
        Row: {
          created_at: string
          ends_on: string
          id: string
          paid: boolean
          plan_id: string
          starts_on: string
          status: string
          student_id: string
          tenant_id: string
        }
        Insert: {
          created_at?: string
          ends_on: string
          id?: string
          paid?: boolean
          plan_id: string
          starts_on: string
          status?: string
          student_id: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          ends_on?: string
          id?: string
          paid?: boolean
          plan_id?: string
          starts_on?: string
          status?: string
          student_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_cafeteria_orders_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "school_cafeteria_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_cafeteria_orders_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_cafeteria_orders_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_cafeteria_plans: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          meals_per_week: number
          name: string
          price: number
          tenant_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          meals_per_week?: number
          name: string
          price?: number
          tenant_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          meals_per_week?: number
          name?: string
          price?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_cafeteria_plans_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_class_subjects: {
        Row: {
          academic_year_id: string
          class_id: string
          coefficient: number
          created_at: string
          id: string
          subject_id: string
          teacher_id: string | null
          tenant_id: string
          weekly_hours: number | null
        }
        Insert: {
          academic_year_id: string
          class_id: string
          coefficient?: number
          created_at?: string
          id?: string
          subject_id: string
          teacher_id?: string | null
          tenant_id: string
          weekly_hours?: number | null
        }
        Update: {
          academic_year_id?: string
          class_id?: string
          coefficient?: number
          created_at?: string
          id?: string
          subject_id?: string
          teacher_id?: string | null
          tenant_id?: string
          weekly_hours?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "school_class_subjects_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "school_academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_class_subjects_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_class_subjects_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "school_subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_class_subjects_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_class_subjects_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_discipline_events: {
        Row: {
          action_taken: string | null
          category: string
          created_at: string
          description: string
          event_date: string
          id: string
          parent_notified_at: string | null
          recorded_by: string | null
          severity: string
          student_id: string
          tenant_id: string
        }
        Insert: {
          action_taken?: string | null
          category: string
          created_at?: string
          description: string
          event_date?: string
          id?: string
          parent_notified_at?: string | null
          recorded_by?: string | null
          severity?: string
          student_id: string
          tenant_id: string
        }
        Update: {
          action_taken?: string | null
          category?: string
          created_at?: string
          description?: string
          event_date?: string
          id?: string
          parent_notified_at?: string | null
          recorded_by?: string | null
          severity?: string
          student_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_discipline_events_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_discipline_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_documents: {
        Row: {
          created_at: string
          document_type: string
          id: string
          staff_id: string | null
          storage_path: string
          student_id: string | null
          tenant_id: string
          title: string
          uploaded_by: string | null
          visibility: string
        }
        Insert: {
          created_at?: string
          document_type?: string
          id?: string
          staff_id?: string | null
          storage_path: string
          student_id?: string | null
          tenant_id: string
          title: string
          uploaded_by?: string | null
          visibility?: string
        }
        Update: {
          created_at?: string
          document_type?: string
          id?: string
          staff_id?: string | null
          storage_path?: string
          student_id?: string | null
          tenant_id?: string
          title?: string
          uploaded_by?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_documents_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_documents_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_documents_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_exams: {
        Row: {
          academic_year_id: string
          class_id: string
          created_at: string
          created_by: string | null
          exam_date: string
          exam_type: string
          id: string
          max_score: number
          period_id: string
          status: string
          subject_id: string
          teacher_id: string | null
          tenant_id: string
          title: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        Insert: {
          academic_year_id: string
          class_id: string
          created_at?: string
          created_by?: string | null
          exam_date: string
          exam_type?: string
          id?: string
          max_score?: number
          period_id: string
          status?: string
          subject_id: string
          teacher_id?: string | null
          tenant_id: string
          title: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Update: {
          academic_year_id?: string
          class_id?: string
          created_at?: string
          created_by?: string | null
          exam_date?: string
          exam_type?: string
          id?: string
          max_score?: number
          period_id?: string
          status?: string
          subject_id?: string
          teacher_id?: string | null
          tenant_id?: string
          title?: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_exams_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "school_academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_exams_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_exams_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "school_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_exams_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "school_subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_exams_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_exams_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_grades: {
        Row: {
          comment: string | null
          created_at: string
          entered_by: string | null
          exam_id: string
          id: string
          score: number
          status: string
          student_id: string
          tenant_id: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        Insert: {
          comment?: string | null
          created_at?: string
          entered_by?: string | null
          exam_id: string
          id?: string
          score: number
          status?: string
          student_id: string
          tenant_id: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string
          entered_by?: string | null
          exam_id?: string
          id?: string
          score?: number
          status?: string
          student_id?: string
          tenant_id?: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_grades_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "school_exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_grades_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_grades_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_guardians: {
        Row: {
          address: string | null
          auth_user_id: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          is_primary: boolean
          phone: string | null
          portal_attempts: number
          portal_code_hash: string | null
          portal_code_updated_at: string | null
          portal_window_started_at: string | null
          relationship: string | null
          tenant_id: string
        }
        Insert: {
          address?: string | null
          auth_user_id?: string | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          is_primary?: boolean
          phone?: string | null
          portal_attempts?: number
          portal_code_hash?: string | null
          portal_code_updated_at?: string | null
          portal_window_started_at?: string | null
          relationship?: string | null
          tenant_id: string
        }
        Update: {
          address?: string | null
          auth_user_id?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          is_primary?: boolean
          phone?: string | null
          portal_attempts?: number
          portal_code_hash?: string | null
          portal_code_updated_at?: string | null
          portal_window_started_at?: string | null
          relationship?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_guardians_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_import_batches: {
        Row: {
          created_at: string
          created_by: string | null
          entity_type: string
          error_report: Json
          error_rows: number
          file_name: string
          id: string
          imported_rows: number
          mapping: Json
          skipped_rows: number
          status: string
          tenant_id: string
          total_rows: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          entity_type: string
          error_report?: Json
          error_rows?: number
          file_name: string
          id?: string
          imported_rows?: number
          mapping?: Json
          skipped_rows?: number
          status?: string
          tenant_id: string
          total_rows?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entity_type?: string
          error_report?: Json
          error_rows?: number
          file_name?: string
          id?: string
          imported_rows?: number
          mapping?: Json
          skipped_rows?: number
          status?: string
          tenant_id?: string
          total_rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "school_import_batches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_invoice_lines: {
        Row: {
          amount: number | null
          description: string
          id: string
          invoice_id: string
          quantity: number
          tenant_id: string
          unit_price: number
        }
        Insert: {
          amount?: number | null
          description: string
          id?: string
          invoice_id: string
          quantity?: number
          tenant_id: string
          unit_price: number
        }
        Update: {
          amount?: number | null
          description?: string
          id?: string
          invoice_id?: string
          quantity?: number
          tenant_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "school_invoice_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "school_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_invoice_lines_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_invoice_reminders: {
        Row: {
          guardian_id: string | null
          id: string
          invoice_id: string
          last_sent_at: string
          recipient_email: string
          reminder_count: number
          tenant_id: string
        }
        Insert: {
          guardian_id?: string | null
          id?: string
          invoice_id: string
          last_sent_at?: string
          recipient_email: string
          reminder_count?: number
          tenant_id: string
        }
        Update: {
          guardian_id?: string | null
          id?: string
          invoice_id?: string
          last_sent_at?: string
          recipient_email?: string
          reminder_count?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_invoice_reminders_guardian_id_fkey"
            columns: ["guardian_id"]
            isOneToOne: false
            referencedRelation: "school_guardians"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_invoice_reminders_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "school_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_invoice_reminders_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_invoices: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          discount: number
          due_date: string | null
          id: string
          invoice_number: string
          issue_date: string
          notes: string | null
          paid_total: number
          status: string
          student_id: string
          subtotal: number
          tenant_id: string
          total: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string
          discount?: number
          due_date?: string | null
          id?: string
          invoice_number: string
          issue_date?: string
          notes?: string | null
          paid_total?: number
          status?: string
          student_id: string
          subtotal?: number
          tenant_id: string
          total?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          discount?: number
          due_date?: string | null
          id?: string
          invoice_number?: string
          issue_date?: string
          notes?: string | null
          paid_total?: number
          status?: string
          student_id?: string
          subtotal?: number
          tenant_id?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "school_invoices_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_invoices_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_leave_requests: {
        Row: {
          created_at: string
          ends_on: string
          id: string
          leave_type: string
          reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          staff_id: string
          starts_on: string
          status: string
          tenant_id: string
        }
        Insert: {
          created_at?: string
          ends_on: string
          id?: string
          leave_type: string
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          staff_id: string
          starts_on: string
          status?: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          ends_on?: string
          id?: string
          leave_type?: string
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          staff_id?: string
          starts_on?: string
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_leave_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_leave_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_library_books: {
        Row: {
          author: string | null
          available_copies: number
          category: string | null
          created_at: string
          id: string
          isbn: string | null
          shelf: string | null
          tenant_id: string
          title: string
          total_copies: number
        }
        Insert: {
          author?: string | null
          available_copies?: number
          category?: string | null
          created_at?: string
          id?: string
          isbn?: string | null
          shelf?: string | null
          tenant_id: string
          title: string
          total_copies?: number
        }
        Update: {
          author?: string | null
          available_copies?: number
          category?: string | null
          created_at?: string
          id?: string
          isbn?: string | null
          shelf?: string | null
          tenant_id?: string
          title?: string
          total_copies?: number
        }
        Relationships: [
          {
            foreignKeyName: "school_library_books_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_library_loans: {
        Row: {
          book_id: string
          borrowed_at: string
          created_at: string
          due_at: string
          id: string
          returned_at: string | null
          status: string
          student_id: string
          tenant_id: string
        }
        Insert: {
          book_id: string
          borrowed_at?: string
          created_at?: string
          due_at: string
          id?: string
          returned_at?: string | null
          status?: string
          student_id: string
          tenant_id: string
        }
        Update: {
          book_id?: string
          borrowed_at?: string
          created_at?: string
          due_at?: string
          id?: string
          returned_at?: string | null
          status?: string
          student_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_library_loans_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "school_library_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_library_loans_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_library_loans_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_matricule_counters: {
        Row: {
          academic_year: number
          last_value: number
          tenant_id: string
        }
        Insert: {
          academic_year: number
          last_value?: number
          tenant_id: string
        }
        Update: {
          academic_year?: number
          last_value?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_matricule_counters_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_parent_notification_log: {
        Row: {
          attendance_date: string
          attendance_status: string
          created_at: string
          id: string
          recipient_email: string
          sent_at: string | null
          status: string
          student_id: string
          tenant_id: string
        }
        Insert: {
          attendance_date: string
          attendance_status: string
          created_at?: string
          id?: string
          recipient_email: string
          sent_at?: string | null
          status?: string
          student_id: string
          tenant_id: string
        }
        Update: {
          attendance_date?: string
          attendance_status?: string
          created_at?: string
          id?: string
          recipient_email?: string
          sent_at?: string | null
          status?: string
          student_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_parent_notification_log_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_parent_notification_log_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          invoice_id: string
          method: string
          notes: string | null
          paid_at: string
          payment_number: string
          received_by: string | null
          reference: string | null
          tenant_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          invoice_id: string
          method: string
          notes?: string | null
          paid_at?: string
          payment_number: string
          received_by?: string | null
          reference?: string | null
          tenant_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          invoice_id?: string
          method?: string
          notes?: string | null
          paid_at?: string
          payment_number?: string
          received_by?: string | null
          reference?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "school_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_payroll_items: {
        Row: {
          base_salary: number
          bonuses: number
          deductions: number
          id: string
          net_amount: number | null
          payment_reference: string | null
          payroll_run_id: string
          staff_id: string
          status: string
          tenant_id: string
        }
        Insert: {
          base_salary?: number
          bonuses?: number
          deductions?: number
          id?: string
          net_amount?: number | null
          payment_reference?: string | null
          payroll_run_id: string
          staff_id: string
          status?: string
          tenant_id: string
        }
        Update: {
          base_salary?: number
          bonuses?: number
          deductions?: number
          id?: string
          net_amount?: number | null
          payment_reference?: string | null
          payroll_run_id?: string
          staff_id?: string
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_payroll_items_payroll_run_id_fkey"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "school_payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_payroll_items_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_payroll_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_payroll_runs: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          currency: string
          id: string
          period_end: string
          period_start: string
          status: string
          tenant_id: string
          total_amount: number
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          currency?: string
          id?: string
          period_end: string
          period_start: string
          status?: string
          tenant_id: string
          total_amount?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          currency?: string
          id?: string
          period_end?: string
          period_start?: string
          status?: string
          tenant_id?: string
          total_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "school_payroll_runs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_periods: {
        Row: {
          academic_year_id: string
          created_at: string
          ends_on: string
          id: string
          name: string
          period_type: string
          starts_on: string
          status: string
          tenant_id: string
        }
        Insert: {
          academic_year_id: string
          created_at?: string
          ends_on: string
          id?: string
          name: string
          period_type: string
          starts_on: string
          status?: string
          tenant_id: string
        }
        Update: {
          academic_year_id?: string
          created_at?: string
          ends_on?: string
          id?: string
          name?: string
          period_type?: string
          starts_on?: string
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_periods_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "school_academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_periods_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_report_cards: {
        Row: {
          appreciation: string | null
          attendance_summary: Json
          average: number
          created_at: string
          generated_at: string
          id: string
          period_id: string
          published_at: string | null
          rank: number
          status: string
          student_id: string
          subject_results: Json
          tenant_id: string
        }
        Insert: {
          appreciation?: string | null
          attendance_summary?: Json
          average: number
          created_at?: string
          generated_at?: string
          id?: string
          period_id: string
          published_at?: string | null
          rank: number
          status?: string
          student_id: string
          subject_results?: Json
          tenant_id: string
        }
        Update: {
          appreciation?: string | null
          attendance_summary?: Json
          average?: number
          created_at?: string
          generated_at?: string
          id?: string
          period_id?: string
          published_at?: string | null
          rank?: number
          status?: string
          student_id?: string
          subject_results?: Json
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_report_cards_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "school_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_report_cards_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_report_cards_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_staff_attendance: {
        Row: {
          attendance_date: string
          created_at: string
          id: string
          minutes_late: number
          note: string | null
          recorded_by: string | null
          staff_id: string
          status: string
          tenant_id: string
        }
        Insert: {
          attendance_date: string
          created_at?: string
          id?: string
          minutes_late?: number
          note?: string | null
          recorded_by?: string | null
          staff_id: string
          status: string
          tenant_id: string
        }
        Update: {
          attendance_date?: string
          created_at?: string
          id?: string
          minutes_late?: number
          note?: string | null
          recorded_by?: string | null
          staff_id?: string
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_staff_attendance_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_staff_attendance_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_staff_contracts: {
        Row: {
          contract_type: string
          created_at: string
          currency: string
          document_path: string | null
          ends_on: string | null
          id: string
          job_title: string
          notes: string | null
          salary: number
          staff_id: string
          starts_on: string
          status: string
          tenant_id: string
        }
        Insert: {
          contract_type: string
          created_at?: string
          currency?: string
          document_path?: string | null
          ends_on?: string | null
          id?: string
          job_title: string
          notes?: string | null
          salary?: number
          staff_id: string
          starts_on: string
          status?: string
          tenant_id: string
        }
        Update: {
          contract_type?: string
          created_at?: string
          currency?: string
          document_path?: string | null
          ends_on?: string | null
          id?: string
          job_title?: string
          notes?: string | null
          salary?: number
          staff_id?: string
          starts_on?: string
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_staff_contracts_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_staff_contracts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_student_access_outbox: {
        Row: {
          attempts: number
          created_at: string
          family_code: string
          id: string
          last_error: string | null
          matricule: string
          next_attempt_at: string
          recipient_email: string
          recipient_name: string
          school_name: string
          school_slug: string
          sent_at: string | null
          status: string
          student_id: string
          student_name: string
          student_portal_code: string | null
          tenant_id: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          family_code: string
          id?: string
          last_error?: string | null
          matricule: string
          next_attempt_at?: string
          recipient_email: string
          recipient_name: string
          school_name: string
          school_slug: string
          sent_at?: string | null
          status?: string
          student_id: string
          student_name: string
          student_portal_code?: string | null
          tenant_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          family_code?: string
          id?: string
          last_error?: string | null
          matricule?: string
          next_attempt_at?: string
          recipient_email?: string
          recipient_name?: string
          school_name?: string
          school_slug?: string
          sent_at?: string | null
          status?: string
          student_id?: string
          student_name?: string
          student_portal_code?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_student_access_outbox_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_student_access_outbox_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_student_guardians: {
        Row: {
          created_at: string
          guardian_id: string
          is_primary: boolean
          receives_academic: boolean
          receives_billing: boolean
          relationship: string | null
          student_id: string
          tenant_id: string
        }
        Insert: {
          created_at?: string
          guardian_id: string
          is_primary?: boolean
          receives_academic?: boolean
          receives_billing?: boolean
          relationship?: string | null
          student_id: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          guardian_id?: string
          is_primary?: boolean
          receives_academic?: boolean
          receives_billing?: boolean
          relationship?: string | null
          student_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_student_guardians_guardian_id_fkey"
            columns: ["guardian_id"]
            isOneToOne: false
            referencedRelation: "school_guardians"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_student_guardians_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_student_guardians_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_subjects: {
        Row: {
          category: string | null
          code: string | null
          created_at: string
          default_coefficient: number
          id: string
          is_active: boolean
          name: string
          tenant_id: string
        }
        Insert: {
          category?: string | null
          code?: string | null
          created_at?: string
          default_coefficient?: number
          id?: string
          is_active?: boolean
          name: string
          tenant_id: string
        }
        Update: {
          category?: string | null
          code?: string | null
          created_at?: string
          default_coefficient?: number
          id?: string
          is_active?: boolean
          name?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_subjects_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_transport_assignments: {
        Row: {
          ends_on: string | null
          id: string
          pickup_point: string | null
          route_id: string
          starts_on: string
          status: string
          student_id: string
          tenant_id: string
        }
        Insert: {
          ends_on?: string | null
          id?: string
          pickup_point?: string | null
          route_id: string
          starts_on?: string
          status?: string
          student_id: string
          tenant_id: string
        }
        Update: {
          ends_on?: string | null
          id?: string
          pickup_point?: string | null
          route_id?: string
          starts_on?: string
          status?: string
          student_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_transport_assignments_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "school_transport_routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_transport_assignments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_transport_assignments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_transport_routes: {
        Row: {
          created_at: string
          driver_name: string | null
          driver_phone: string | null
          fee: number
          id: string
          is_active: boolean
          name: string
          pickup_points: Json
          tenant_id: string
          vehicle: string | null
        }
        Insert: {
          created_at?: string
          driver_name?: string | null
          driver_phone?: string | null
          fee?: number
          id?: string
          is_active?: boolean
          name: string
          pickup_points?: Json
          tenant_id: string
          vehicle?: string | null
        }
        Update: {
          created_at?: string
          driver_name?: string | null
          driver_phone?: string | null
          fee?: number
          id?: string
          is_active?: boolean
          name?: string
          pickup_points?: Json
          tenant_id?: string
          vehicle?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_transport_routes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      site_templates: {
        Row: {
          active: boolean
          key: string
          name: string
          sections: Json
          theme: Json
          updated_at: string
        }
        Insert: {
          active?: boolean
          key: string
          name: string
          sections?: Json
          theme?: Json
          updated_at?: string
        }
        Update: {
          active?: boolean
          key?: string
          name?: string
          sections?: Json
          theme?: Json
          updated_at?: string
        }
        Relationships: []
      }
      site_versions: {
        Row: {
          content: Json
          created_at: string
          id: string
          published_by: string | null
          tenant_id: string
        }
        Insert: {
          content: Json
          created_at?: string
          id?: string
          published_by?: string | null
          tenant_id: string
        }
        Update: {
          content?: Json
          created_at?: string
          id?: string
          published_by?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_versions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      sites: {
        Row: {
          draft: Json
          draft_updated_at: string
          id: string
          published: Json | null
          published_at: string | null
          template: string
          tenant_id: string
        }
        Insert: {
          draft?: Json
          draft_updated_at?: string
          id?: string
          published?: Json | null
          published_at?: string | null
          template?: string
          tenant_id: string
        }
        Update: {
          draft?: Json
          draft_updated_at?: string
          id?: string
          published?: Json | null
          published_at?: string | null
          template?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sites_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      student_portal_attempts: {
        Row: {
          attempts: number
          student_id: string
          tenant_id: string
          window_started_at: string
        }
        Insert: {
          attempts?: number
          student_id: string
          tenant_id: string
          window_started_at?: string
        }
        Update: {
          attempts?: number
          student_id?: string
          tenant_id?: string
          window_started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_portal_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_portal_attempts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          billing_cycle: string
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          id: string
          plan_code: string
          provider: string | null
          provider_ref: string | null
          status: string
          tenant_id: string
        }
        Insert: {
          billing_cycle?: string
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          id?: string
          plan_code: string
          provider?: string | null
          provider_ref?: string | null
          status?: string
          tenant_id: string
        }
        Update: {
          billing_cycle?: string
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          id?: string
          plan_code?: string
          provider?: string | null
          provider_ref?: string | null
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_plan_code_fkey"
            columns: ["plan_code"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "subscriptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_admin_mfa_sessions: {
        Row: {
          expires_at: string
          session_id: string
          tenant_id: string
          user_id: string
          verified_at: string
        }
        Insert: {
          expires_at: string
          session_id: string
          tenant_id: string
          user_id: string
          verified_at?: string
        }
        Update: {
          expires_at?: string
          session_id?: string
          tenant_id?: string
          user_id?: string
          verified_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_admin_mfa_sessions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_chat_rate_limits: {
        Row: {
          message_count: number
          tenant_id: string
          visitor_id: string
          window_started_at: string
        }
        Insert: {
          message_count?: number
          tenant_id: string
          visitor_id: string
          window_started_at?: string
        }
        Update: {
          message_count?: number
          tenant_id?: string
          visitor_id?: string
          window_started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_chat_rate_limits_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_chat_rate_limits_visitor_id_tenant_id_fkey"
            columns: ["visitor_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "tenant_chat_visitors"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      tenant_chat_session_rate_limits: {
        Row: {
          ip_hash: string
          session_count: number
          tenant_id: string
          window_started_at: string
        }
        Insert: {
          ip_hash: string
          session_count?: number
          tenant_id: string
          window_started_at?: string
        }
        Update: {
          ip_hash?: string
          session_count?: number
          tenant_id?: string
          window_started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_chat_session_rate_limits_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_chat_settings: {
        Row: {
          accent_color: string
          brand_logo_path: string | null
          created_at: string
          require_name: boolean
          tenant_id: string
          updated_at: string
          welcome_message: string
          widget_enabled: boolean
        }
        Insert: {
          accent_color?: string
          brand_logo_path?: string | null
          created_at?: string
          require_name?: boolean
          tenant_id: string
          updated_at?: string
          welcome_message?: string
          widget_enabled?: boolean
        }
        Update: {
          accent_color?: string
          brand_logo_path?: string | null
          created_at?: string
          require_name?: boolean
          tenant_id?: string
          updated_at?: string
          welcome_message?: string
          widget_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "tenant_chat_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_chat_visitors: {
        Row: {
          contact_email: string | null
          created_at: string
          display_name: string | null
          expires_at: string
          id: string
          last_seen_at: string
          revoked_at: string | null
          tenant_id: string
          token_hash: string
        }
        Insert: {
          contact_email?: string | null
          created_at?: string
          display_name?: string | null
          expires_at?: string
          id?: string
          last_seen_at?: string
          revoked_at?: string | null
          tenant_id: string
          token_hash: string
        }
        Update: {
          contact_email?: string | null
          created_at?: string
          display_name?: string | null
          expires_at?: string
          id?: string
          last_seen_at?: string
          revoked_at?: string | null
          tenant_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_chat_visitors_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_conversation_participants: {
        Row: {
          added_by: string | null
          conversation_id: string
          joined_at: string
          left_at: string | null
          tenant_id: string
          user_id: string
        }
        Insert: {
          added_by?: string | null
          conversation_id: string
          joined_at?: string
          left_at?: string | null
          tenant_id: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          conversation_id?: string
          joined_at?: string
          left_at?: string | null
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_conversation_participants_conversation_id_tenant_id_fkey"
            columns: ["conversation_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "tenant_conversations"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "tenant_conversation_participants_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_conversations: {
        Row: {
          assigned_to: string | null
          created_at: string
          created_by: string | null
          id: string
          last_message_at: string
          status: string
          tenant_id: string
          title: string | null
          type: string
          updated_at: string
          visitor_id: string | null
        }
        Insert: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          last_message_at?: string
          status?: string
          tenant_id: string
          title?: string | null
          type: string
          updated_at?: string
          visitor_id?: string | null
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          last_message_at?: string
          status?: string
          tenant_id?: string
          title?: string | null
          type?: string
          updated_at?: string
          visitor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_conversations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_conversations_visitor_id_tenant_id_fkey"
            columns: ["visitor_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "tenant_chat_visitors"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      tenant_customer_email_conversations: {
        Row: {
          created_at: string
          created_by: string
          customer_email: string
          customer_name: string
          id: string
          last_message_at: string
          last_message_preview: string | null
          status: string
          subject: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          customer_email: string
          customer_name?: string
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          status?: string
          subject: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          customer_email?: string
          customer_name?: string
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          status?: string
          subject?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_customer_email_conversations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_customer_email_messages: {
        Row: {
          attachments: Json
          body_html: string
          body_text: string
          conversation_id: string
          created_at: string
          delivery_error: string | null
          delivery_status: string
          id: string
          provider_message_id: string | null
          sender_avatar_url: string | null
          sender_id: string | null
          sender_name: string
          sender_signature: string | null
          sender_signoff: string | null
          sender_type: string
          tenant_id: string
        }
        Insert: {
          attachments?: Json
          body_html?: string
          body_text?: string
          conversation_id: string
          created_at?: string
          delivery_error?: string | null
          delivery_status?: string
          id?: string
          provider_message_id?: string | null
          sender_avatar_url?: string | null
          sender_id?: string | null
          sender_name: string
          sender_signature?: string | null
          sender_signoff?: string | null
          sender_type: string
          tenant_id: string
        }
        Update: {
          attachments?: Json
          body_html?: string
          body_text?: string
          conversation_id?: string
          created_at?: string
          delivery_error?: string | null
          delivery_status?: string
          id?: string
          provider_message_id?: string | null
          sender_avatar_url?: string | null
          sender_id?: string | null
          sender_name?: string
          sender_signature?: string | null
          sender_signoff?: string | null
          sender_type?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_customer_email_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "tenant_customer_email_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_customer_email_messages_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_customer_email_profiles: {
        Row: {
          avatar_url: string | null
          display_name: string
          signature: string
          signoff: string
          tenant_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          display_name?: string
          signature?: string
          signoff?: string
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          display_name?: string
          signature?: string
          signoff?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_customer_email_profiles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_email_security_cases: {
        Row: {
          assigned_department: string | null
          assigned_to: string | null
          assignment_updated_at: string | null
          body_excerpt: string | null
          created_at: string
          created_by: string | null
          decision: string | null
          decision_note: string | null
          detection_rule: string
          evidence: Json
          id: string
          owner_email: string | null
          reasons: Json
          recipient: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          sender_identity: string | null
          severity: string
          status: string
          subject: string | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          assigned_department?: string | null
          assigned_to?: string | null
          assignment_updated_at?: string | null
          body_excerpt?: string | null
          created_at?: string
          created_by?: string | null
          decision?: string | null
          decision_note?: string | null
          detection_rule: string
          evidence?: Json
          id?: string
          owner_email?: string | null
          reasons?: Json
          recipient?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sender_identity?: string | null
          severity?: string
          status?: string
          subject?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          assigned_department?: string | null
          assigned_to?: string | null
          assignment_updated_at?: string | null
          body_excerpt?: string | null
          created_at?: string
          created_by?: string | null
          decision?: string | null
          decision_note?: string | null
          detection_rule?: string
          evidence?: Json
          id?: string
          owner_email?: string | null
          reasons?: Json
          recipient?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sender_identity?: string | null
          severity?: string
          status?: string
          subject?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_email_security_cases_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_email_security_controls: {
        Row: {
          reason: string | null
          review_due_at: string | null
          status: string
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          reason?: string | null
          review_due_at?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          reason?: string | null
          review_due_at?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_email_security_controls_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_email_security_responses: {
        Row: {
          answers: Json
          case_id: string
          created_at: string
          id: string
          submitted_at: string
          submitted_by: string
          supporting_url: string | null
          tenant_id: string
        }
        Insert: {
          answers?: Json
          case_id: string
          created_at?: string
          id?: string
          submitted_at?: string
          submitted_by: string
          supporting_url?: string | null
          tenant_id: string
        }
        Update: {
          answers?: Json
          case_id?: string
          created_at?: string
          id?: string
          submitted_at?: string
          submitted_by?: string
          supporting_url?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_email_security_responses_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: true
            referencedRelation: "tenant_email_security_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_email_security_responses_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_live_message_purchases: {
        Row: {
          created_at: string
          id: string
          message_quantity: number
          paid_at: string | null
          provider: string
          provider_reference: string | null
          status: string
          tenant_id: string
          total_fcfa: number | null
          unit_price_fcfa: number
        }
        Insert: {
          created_at?: string
          id?: string
          message_quantity: number
          paid_at?: string | null
          provider?: string
          provider_reference?: string | null
          status?: string
          tenant_id: string
          total_fcfa?: number | null
          unit_price_fcfa?: number
        }
        Update: {
          created_at?: string
          id?: string
          message_quantity?: number
          paid_at?: string | null
          provider?: string
          provider_reference?: string | null
          status?: string
          tenant_id?: string
          total_fcfa?: number | null
          unit_price_fcfa?: number
        }
        Relationships: [
          {
            foreignKeyName: "tenant_live_message_purchases_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_live_message_wallets: {
        Row: {
          free_received_used: number
          free_sent_used: number
          paid_message_balance: number
          tenant_id: string
          updated_at: string
        }
        Insert: {
          free_received_used?: number
          free_sent_used?: number
          paid_message_balance?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          free_received_used?: number
          free_sent_used?: number
          paid_message_balance?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_live_message_wallets_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_members: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          role: string
          tenant_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id?: string
          role: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          role?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_members_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_message_reads: {
        Row: {
          conversation_id: string
          message_id: string
          read_at: string
          tenant_id: string
          user_id: string
        }
        Insert: {
          conversation_id: string
          message_id: string
          read_at?: string
          tenant_id: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          message_id?: string
          read_at?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_message_reads_conversation_id_tenant_id_fkey"
            columns: ["conversation_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "tenant_conversations"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "tenant_message_reads_message_id_conversation_id_tenant_id_fkey"
            columns: ["message_id", "conversation_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "tenant_messages"
            referencedColumns: ["id", "conversation_id", "tenant_id"]
          },
        ]
      }
      tenant_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          sender_id: string | null
          sender_type: string
          tenant_id: string
          visitor_id: string | null
        }
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          sender_id?: string | null
          sender_type: string
          tenant_id: string
          visitor_id?: string | null
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          sender_id?: string | null
          sender_type?: string
          tenant_id?: string
          visitor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_messages_conversation_id_tenant_id_fkey"
            columns: ["conversation_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "tenant_conversations"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "tenant_messages_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_messages_visitor_id_tenant_id_fkey"
            columns: ["visitor_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "tenant_chat_visitors"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      tenant_payment_secrets: {
        Row: {
          fedapay_public_key: string | null
          fedapay_secret_key: string | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          fedapay_public_key?: string | null
          fedapay_secret_key?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          fedapay_public_key?: string | null
          fedapay_secret_key?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_payment_secrets_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_public_api_keys: {
        Row: {
          allowed_origins: string[]
          created_at: string
          created_by: string
          id: string
          key_hash: string
          key_prefix: string
          key_type: string
          last_used_at: string | null
          name: string
          revoked_at: string | null
          scopes: string[]
          tenant_id: string
        }
        Insert: {
          allowed_origins?: string[]
          created_at?: string
          created_by: string
          id?: string
          key_hash: string
          key_prefix: string
          key_type?: string
          last_used_at?: string | null
          name: string
          revoked_at?: string | null
          scopes?: string[]
          tenant_id: string
        }
        Update: {
          allowed_origins?: string[]
          created_at?: string
          created_by?: string
          id?: string
          key_hash?: string
          key_prefix?: string
          key_type?: string
          last_used_at?: string | null
          name?: string
          revoked_at?: string | null
          scopes?: string[]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_public_api_keys_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_social_accounts: {
        Row: {
          access_token_ciphertext: string
          account_name: string
          account_type: string
          connected_at: string
          connected_by: string | null
          disconnected_at: string | null
          external_account_id: string
          id: string
          metadata: Json
          provider: string
          refresh_token_ciphertext: string | null
          scopes: string[]
          status: string
          tenant_id: string
          token_expires_at: string | null
          updated_at: string
          username: string | null
        }
        Insert: {
          access_token_ciphertext: string
          account_name: string
          account_type: string
          connected_at?: string
          connected_by?: string | null
          disconnected_at?: string | null
          external_account_id: string
          id?: string
          metadata?: Json
          provider: string
          refresh_token_ciphertext?: string | null
          scopes?: string[]
          status?: string
          tenant_id: string
          token_expires_at?: string | null
          updated_at?: string
          username?: string | null
        }
        Update: {
          access_token_ciphertext?: string
          account_name?: string
          account_type?: string
          connected_at?: string
          connected_by?: string | null
          disconnected_at?: string | null
          external_account_id?: string
          id?: string
          metadata?: Json
          provider?: string
          refresh_token_ciphertext?: string | null
          scopes?: string[]
          status?: string
          tenant_id?: string
          token_expires_at?: string | null
          updated_at?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_social_accounts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_social_catalog_feeds: {
        Row: {
          created_by: string | null
          tenant_id: string
          token_hash: string
          updated_at: string
        }
        Insert: {
          created_by?: string | null
          tenant_id: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          created_by?: string | null
          tenant_id?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_social_catalog_feeds_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_social_oauth_candidates: {
        Row: {
          access_token_ciphertext: string
          account_name: string
          account_type: string
          created_at: string
          created_by: string | null
          expires_at: string
          external_account_id: string
          id: string
          metadata: Json
          provider: string
          scopes: string[]
          state_hash: string
          tenant_id: string
          username: string | null
        }
        Insert: {
          access_token_ciphertext: string
          account_name: string
          account_type: string
          created_at?: string
          created_by?: string | null
          expires_at: string
          external_account_id: string
          id?: string
          metadata?: Json
          provider: string
          scopes?: string[]
          state_hash: string
          tenant_id: string
          username?: string | null
        }
        Update: {
          access_token_ciphertext?: string
          account_name?: string
          account_type?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          external_account_id?: string
          id?: string
          metadata?: Json
          provider?: string
          scopes?: string[]
          state_hash?: string
          tenant_id?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_social_oauth_candidates_state_hash_fkey"
            columns: ["state_hash"]
            isOneToOne: false
            referencedRelation: "tenant_social_oauth_states"
            referencedColumns: ["state_hash"]
          },
          {
            foreignKeyName: "tenant_social_oauth_candidates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_social_oauth_states: {
        Row: {
          consumed_at: string | null
          created_at: string
          expires_at: string
          provider: string
          state_hash: string
          tenant_id: string
          user_id: string
        }
        Insert: {
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          provider: string
          state_hash: string
          tenant_id: string
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          provider?: string
          state_hash?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_social_oauth_states_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_social_publications: {
        Row: {
          caption: string
          created_at: string
          created_by: string | null
          destination_url: string
          error_code: string | null
          external_post_id: string | null
          external_post_url: string | null
          id: string
          idempotency_key: string
          metadata: Json
          provider: string
          published_at: string | null
          scheduled_at: string | null
          social_account_id: string | null
          source_id: string | null
          source_type: string
          status: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          caption: string
          created_at?: string
          created_by?: string | null
          destination_url: string
          error_code?: string | null
          external_post_id?: string | null
          external_post_url?: string | null
          id?: string
          idempotency_key: string
          metadata?: Json
          provider: string
          published_at?: string | null
          scheduled_at?: string | null
          social_account_id?: string | null
          source_id?: string | null
          source_type?: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          caption?: string
          created_at?: string
          created_by?: string | null
          destination_url?: string
          error_code?: string | null
          external_post_id?: string | null
          external_post_url?: string | null
          id?: string
          idempotency_key?: string
          metadata?: Json
          provider?: string
          published_at?: string | null
          scheduled_at?: string | null
          social_account_id?: string | null
          source_id?: string | null
          source_type?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_social_publications_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "tenant_social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_social_publications_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          address: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string
          currency: string
          date_format: string
          email: string | null
          enabled_modules: string[]
          id: string
          locale: string
          name: string
          phone: string | null
          plan_code: string
          sector: string
          settings: Json
          slug: string
          status: string
          suspended_reason: string | null
          timezone: string
        }
        Insert: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by: string
          currency?: string
          date_format?: string
          email?: string | null
          enabled_modules?: string[]
          id?: string
          locale?: string
          name: string
          phone?: string | null
          plan_code?: string
          sector?: string
          settings?: Json
          slug: string
          status?: string
          suspended_reason?: string | null
          timezone?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          date_format?: string
          email?: string | null
          enabled_modules?: string[]
          id?: string
          locale?: string
          name?: string
          phone?: string | null
          plan_code?: string
          sector?: string
          settings?: Json
          slug?: string
          status?: string
          suspended_reason?: string | null
          timezone?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenants_plan_code_fkey"
            columns: ["plan_code"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["code"]
          },
        ]
      }
      user_devices: {
        Row: {
          created_at: string
          id: string
          label: string
          last_seen_at: string
          session_id: string | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          label: string
          last_seen_at?: string
          session_id?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          last_seen_at?: string
          session_id?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invitation: { Args: { p_token: string }; Returns: Json }
      accept_platform_staff_invitation: {
        Args: { p_token_hash: string }
        Returns: boolean
      }
      admin_assign_security_case: {
        Args: {
          p_assignee: string
          p_case_id: string
          p_case_type: string
          p_department?: string
          p_note?: string
        }
        Returns: boolean
      }
      admin_complete_payout: {
        Args: { p_payout: string; p_reference: string }
        Returns: undefined
      }
      admin_delete_tenant: { Args: { p_tenant: string }; Returns: undefined }
      admin_get_platform_organization: { Args: never; Returns: Json }
      admin_get_smart_delivery_overview: { Args: never; Returns: Json }
      admin_grant_plan: {
        Args: { p_days: number; p_plan: string; p_tenant: string }
        Returns: undefined
      }
      admin_list_platform_departments: {
        Args: never
        Returns: {
          active: boolean
          code: string
          description: string
          head_user_id: string
          name: string
          parent_name: string
          sla_hours: number
        }[]
      }
      admin_list_platform_directorates: {
        Args: never
        Returns: {
          code: string
          department_codes: string[]
          description: string
          head_user_id: string
          name: string
        }[]
      }
      admin_list_platform_security_agents: {
        Args: never
        Returns: {
          departments: string[]
          display_name: string
          email: string
          professional_title: string
          user_id: string
        }[]
      }
      admin_list_platform_staff: {
        Args: never
        Returns: {
          active: boolean
          department: string
          departments: string[]
          display_name: string
          email: string
          invited_at: string
          last_sign_in_at: string
          permissions: string[]
          user_id: string
        }[]
      }
      admin_list_platform_staff_directory: {
        Args: never
        Returns: {
          active: boolean
          department: string
          departments: string[]
          display_name: string
          email: string
          invited_at: string
          last_sign_in_at: string
          permissions: string[]
          professional_title: string
          user_id: string
        }[]
      }
      admin_list_platform_staff_invitations: {
        Args: never
        Returns: {
          created_at: string
          departments: string[]
          display_name: string
          email: string
          email_title: string
          expires_at: string
          id: string
        }[]
      }
      admin_live_message_analytics: { Args: never; Returns: Json }
      admin_monitoring_payment_events: {
        Args: never
        Returns: {
          created_at: string
          id: string
          type: string
        }[]
      }
      admin_overview: { Args: never; Returns: Json }
      admin_reject_payout: {
        Args: { p_payout: string; p_reason: string }
        Returns: undefined
      }
      admin_remove_platform_staff: {
        Args: { p_user: string }
        Returns: boolean
      }
      admin_set_admin: {
        Args: { p_on: boolean; p_user: string }
        Returns: undefined
      }
      admin_set_platform_department_head: {
        Args: { p_department: string; p_head: string; p_sla_hours?: number }
        Returns: boolean
      }
      admin_set_platform_directorate_head: {
        Args: { p_directorate: string; p_head: string }
        Returns: boolean
      }
      admin_set_platform_theme_mode: {
        Args: { p_mode: string }
        Returns: undefined
      }
      admin_set_support: {
        Args: { p_on: boolean; p_user: string }
        Returns: undefined
      }
      admin_set_tenant_status: {
        Args: { p_reason: string; p_status: string; p_tenant: string }
        Returns: undefined
      }
      admin_update_delivery_country_policy: {
        Args: {
          p_country_code: string
          p_enabled: boolean
          p_max_delivery_fee?: number
          p_max_distance_km?: number
          p_settings?: Json
        }
        Returns: undefined
      }
      admin_update_delivery_provider: {
        Args: {
          p_enabled: boolean
          p_provider_key: string
          p_public_config?: Json
        }
        Returns: undefined
      }
      admin_update_platform_email_brand: {
        Args: {
          p_default_signoff: string
          p_default_title: string
          p_logo_url: string
        }
        Returns: boolean
      }
      admin_update_platform_staff: {
        Args: {
          p_active?: boolean
          p_department: string
          p_permissions: string[]
          p_user: string
        }
        Returns: boolean
      }
      admin_update_platform_staff_email_identity: {
        Args: {
          p_display_name: string
          p_email_signoff: string
          p_email_title: string
          p_user: string
        }
        Returns: boolean
      }
      admin_update_platform_staff_multi: {
        Args: { p_active?: boolean; p_departments: string[]; p_user: string }
        Returns: boolean
      }
      admin_update_platform_staff_title: {
        Args: { p_title: string; p_user: string }
        Returns: boolean
      }
      admin_upsert_delivery_economic_observation: {
        Args: {
          p_confidence?: number
          p_country_code: string
          p_currency: string
          p_freshness_seconds?: number
          p_metric: string
          p_observed_at: string
          p_source_name: string
          p_source_url: string
          p_unit: string
          p_value: number
        }
        Returns: string
      }
      admin_users: { Args: never; Returns: Json }
      apply_commerce_stock_delta: {
        Args: { p_delta: number; p_product_name: string; p_tenant: string }
        Returns: undefined
      }
      apply_construction_material_delta: {
        Args: { p_delta: number; p_material_name: string; p_tenant: string }
        Returns: undefined
      }
      approve_smart_delivery_pricing: {
        Args: { p_tenant_id: string }
        Returns: boolean
      }
      attach_platform_cv: {
        Args: { p_opportunity_id: string }
        Returns: boolean
      }
      authorize_tenant_permission_for_user: {
        Args: {
          p_permission: string
          p_session_id: string
          p_tenant_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      can_read_tenant_shell: { Args: { _tenant: string }; Returns: boolean }
      cancel_account_deletion: { Args: never; Returns: boolean }
      cancel_pending_restaurant_order: {
        Args: { p_order: string; p_tracking_token: string }
        Returns: Json
      }
      cancel_tenant_deletion: { Args: { p_tenant: string }; Returns: boolean }
      claim_email_outbox: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          created_at: string
          id: string
          idempotency_key: string
          last_error: string | null
          last_http_status: number | null
          lock_token: string | null
          locked_at: string | null
          payload: Json
          provider: string | null
          provider_message_id: string | null
          recipient_email: string
          run_after: string
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "email_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_platform_admin: { Args: never; Returns: boolean }
      claim_platform_staff: { Args: never; Returns: boolean }
      claim_platform_staff_permission: {
        Args: { p_permission: string }
        Returns: boolean
      }
      claim_platform_support: { Args: never; Returns: boolean }
      claim_smart_delivery_jobs: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          created_at: string
          id: string
          job_type: string
          last_error_code: string | null
          lock_token: string | null
          locked_at: string | null
          payload: Json
          run_after: string
          status: string
          tenant_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "delivery_engine_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      close_restaurant_cash_shift: {
        Args: { p_closing_cash: number; p_notes?: string; p_shift_id: string }
        Returns: Json
      }
      confirm_live_message_purchase: {
        Args: {
          p_paid_amount: number
          p_provider_reference: string
          p_purchase_id: string
        }
        Returns: boolean
      }
      consume_public_submission_limit: {
        Args: {
          p_bucket_key: string
          p_limit: number
          p_window_seconds: number
        }
        Returns: boolean
      }
      consume_tenant_chat_rate_limit: {
        Args: { p_limit?: number; p_tenant_id: string; p_visitor_id: string }
        Returns: boolean
      }
      consume_tenant_chat_session_rate_limit: {
        Args: { p_ip_hash: string; p_limit?: number; p_tenant_id: string }
        Returns: boolean
      }
      create_internal_conversation: {
        Args: {
          p_participant_ids: string[]
          p_tenant_id: string
          p_title: string
          p_type: string
        }
        Returns: string
      }
      create_reservation: {
        Args: {
          p_email: string
          p_name: string
          p_notes: string
          p_party: number
          p_phone: string
          p_slug: string
          p_starts: string
        }
        Returns: Json
      }
      create_tenant: {
        Args: {
          p_address: string
          p_city: string
          p_country: string
          p_currency: string
          p_email: string
          p_locale: string
          p_name: string
          p_phone: string
          p_plan: string
          p_sector: string
          p_site: Json
          p_slug: string
          p_template: string
        }
        Returns: Json
      }
      dispatch_eloogo_support_sla_escalations: { Args: never; Returns: number }
      dispatch_platform_workflow_escalations: { Args: never; Returns: number }
      dispatch_subscription_lifecycle_notifications: {
        Args: never
        Returns: number
      }
      driver_confirm_cash_payment: { Args: { p_order: string }; Returns: Json }
      driver_set_status: {
        Args: { p_order: string; p_status: string }
        Returns: undefined
      }
      effective_plan: { Args: { _tenant: string }; Returns: string }
      enqueue_subscription_notice: {
        Args: {
          p_body: string
          p_event_key: string
          p_subscription_id: string
          p_tenant_id: string
          p_title: string
        }
        Returns: undefined
      }
      enqueue_tenant_notification: {
        Args: {
          p_action_url: string
          p_actor: string
          p_body: string
          p_event_key: string
          p_tenant_id: string
          p_title: string
        }
        Returns: undefined
      }
      get_eloogo_support_message_profiles: {
        Args: { p_conversation_id: string }
        Returns: {
          avatar_url: string
          display_name: string
          role: string
          user_id: string
        }[]
      }
      get_invitation_by_token_hash: {
        Args: { p_token_hash: string }
        Returns: Json
      }
      get_invitation_preview: { Args: { p_token: string }; Returns: Json }
      get_notification_vapid_public_key: { Args: never; Returns: string }
      get_order_tracking: { Args: { p_token: string }; Returns: Json }
      get_platform_theme_mode: { Args: never; Returns: string }
      get_public_site: { Args: { p_slug: string }; Returns: Json }
      get_school_family_portal: {
        Args: { p_code: string; p_email: string; p_slug: string }
        Returns: Json
      }
      get_school_reference_options: {
        Args: {
          p_parent_kind: string
          p_reference_kind: string
          p_tenant: string
        }
        Returns: {
          id: string
          label: string
          title: string
        }[]
      }
      get_student_portal: {
        Args: { p_code: string; p_matricule: string; p_slug: string }
        Returns: Json
      }
      get_tenant_unread_message_counts: {
        Args: { p_tenant_id: string }
        Returns: {
          conversation_id: string
          unread_count: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_tenant_permission: {
        Args: { _perm: string; _tenant: string }
        Returns: boolean
      }
      is_active_conversation_participant: {
        Args: {
          p_conversation_id: string
          p_tenant_id: string
          p_user_id?: string
        }
        Returns: boolean
      }
      is_published_media: { Args: { p_path: string }; Returns: boolean }
      is_support_tenant_owner: {
        Args: { p_tenant_id: string }
        Returns: boolean
      }
      is_tenant_member: { Args: { _tenant: string }; Returns: boolean }
      list_platform_opportunities: {
        Args: { p_kind?: string }
        Returns: {
          created_at: string
          cv_url: string
          email: string
          experience: string
          id: string
          kind: string
          message: string
          name: string
          organization: string
          phone: string
          role: string
          status: string
        }[]
      }
      list_platform_support_agents: {
        Args: never
        Returns: {
          avatar_url: string
          display_name: string
          email: string
          email_signoff: string
          professional_title: string
          role: string
          user_id: string
        }[]
      }
      list_public_slugs: {
        Args: never
        Returns: {
          published_at: string
          slug: string
        }[]
      }
      list_support_contact_tenants: {
        Args: never
        Returns: {
          id: string
          name: string
          sector: string
          slug: string
        }[]
      }
      localize_notification_status_text: {
        Args: { p_locale: string; p_text: string }
        Returns: string
      }
      localize_notification_status_text_extended: {
        Args: { p_locale: string; p_text: string }
        Returns: string
      }
      localize_notification_status_text_final: {
        Args: { p_locale: string; p_text: string }
        Returns: string
      }
      log_action: {
        Args: { p_action: string; p_details: Json; p_tenant: string }
        Returns: undefined
      }
      mp_cancel_pending_order: {
        Args: {
          p_order_id: string
          p_payment_attempt_id: string
          p_provider_reference: string
          p_reason: string
        }
        Returns: boolean
      }
      mp_create_checkout_order: {
        Args: {
          p_buyer_email: string
          p_buyer_user_id: string
          p_cart_id: string
          p_currency: string
          p_idempotency_key: string
          p_payment_provider: string
          p_shipping_address: Json
        }
        Returns: Json
      }
      mp_create_product_with_default_variant: {
        Args: {
          p_brand: string
          p_category_id: string
          p_compare_at_price_minor: number
          p_condition: string
          p_currency: string
          p_description: string
          p_initial_quantity: number
          p_price_minor: number
          p_slug: string
          p_store_id: string
          p_title: string
        }
        Returns: Json
      }
      mp_create_seller_and_store: {
        Args: {
          p_country_code: string
          p_description: string
          p_display_name: string
          p_legal_name: string
          p_owner_user_id: string
          p_seller_kind: string
          p_store_name: string
          p_store_slug: string
        }
        Returns: Json
      }
      mp_finalize_fedapay_payment: {
        Args: {
          p_amount_minor: number
          p_currency: string
          p_event_id: string
          p_order_id: string
          p_payment_attempt_id: string
          p_provider_reference: string
        }
        Returns: boolean
      }
      mp_finalize_refund: {
        Args: {
          p_actor_user_id: string
          p_provider_reference: string
          p_refund_id: string
        }
        Returns: boolean
      }
      mp_finalize_seller_payout: {
        Args: {
          p_actor_user_id: string
          p_payout_id: string
          p_provider_reference: string
        }
        Returns: boolean
      }
      mp_release_inventory_reservation: {
        Args: { p_final_status?: string; p_reservation_id: string }
        Returns: boolean
      }
      mp_reserve_inventory: {
        Args: {
          p_checkout_key: string
          p_quantity: number
          p_ttl_seconds?: number
          p_variant_id: string
        }
        Returns: Json
      }
      mp_set_cart_item: {
        Args: { p_cart_id: string; p_quantity: number; p_variant_id: string }
        Returns: Json
      }
      my_account_deletion_status: {
        Args: never
        Returns: {
          requested: boolean
          scheduled_for: string
        }[]
      }
      my_driver_orders: {
        Args: never
        Returns: {
          commission_amount: number | null
          commission_rate: number | null
          created_at: string
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          delivery_address: string | null
          delivery_fee: number
          delivery_quote_id: string | null
          delivery_snapshot: Json | null
          dest_lat: number | null
          dest_lng: number | null
          discount: number
          driver_id: string | null
          driver_lat: number | null
          driver_lng: number | null
          driver_path: Json
          driver_updated_at: string | null
          id: string
          items: Json
          manual_payment_notified_at: string | null
          net_amount: number | null
          notes: string | null
          number: number
          payment_flow: string
          payment_method: string | null
          payment_mode: string | null
          payment_reference: string | null
          payment_status: string
          promo_code: string | null
          source: string
          status: string
          subtotal: number
          table_label: string | null
          tenant_id: string
          total: number
          tracking_token: string
          type: string
          updated_at: string
          zone_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      my_permissions: { Args: { _tenant: string }; Returns: string[] }
      my_platform_staff_profile: { Args: never; Returns: Json }
      my_platform_staff_summary: { Args: never; Returns: Json }
      my_tenants_for_selection: {
        Args: never
        Returns: {
          id: string
          name: string
          plan_code: string
          role: string
          sector: string
          slug: string
        }[]
      }
      notify_platform_admins: {
        Args: { p_body: string; p_event_key: string; p_title: string }
        Returns: undefined
      }
      notify_platform_staff_inbox_reply: {
        Args: {
          p_action_url: string
          p_body: string
          p_event_key: string
          p_title: string
        }
        Returns: undefined
      }
      place_order: {
        Args: {
          p_address?: string
          p_email?: string
          p_items?: Json
          p_lat?: number
          p_lng?: number
          p_name: string
          p_notes?: string
          p_payment_method?: string
          p_phone: string
          p_promo?: string
          p_slug: string
          p_source?: string
          p_table?: string
          p_type: string
          p_zone?: string
        }
        Returns: Json
      }
      place_order_with_delivery_quote: {
        Args: {
          p_address: string
          p_email: string
          p_items: Json
          p_lat: number
          p_lng: number
          p_name: string
          p_notes: string
          p_payment_method: string
          p_phone: string
          p_promo: string
          p_quote_id: string
          p_slug: string
          p_source: string
          p_table: string
          p_type: string
        }
        Returns: Json
      }
      platform_add_work_item_note: {
        Args: { p_note: string; p_work_item: string }
        Returns: boolean
      }
      platform_approve_work_item: {
        Args: { p_approve: boolean; p_note?: string; p_work_item: string }
        Returns: boolean
      }
      platform_assign_work_item: {
        Args: { p_assignee: string; p_note?: string; p_work_item: string }
        Returns: boolean
      }
      platform_can_manage_department: {
        Args: { p_department: string }
        Returns: boolean
      }
      platform_create_department_case: {
        Args: {
          p_approval_required?: boolean
          p_category: string
          p_department: string
          p_description: string
          p_priority?: string
          p_title: string
        }
        Returns: string
      }
      platform_create_work_item: {
        Args: {
          p_approval_required?: boolean
          p_assignee?: string
          p_department: string
          p_description: string
          p_due_at?: string
          p_priority?: string
          p_title: string
        }
        Returns: string
      }
      platform_list_department_staff: {
        Args: { p_department: string }
        Returns: {
          display_name: string
          professional_title: string
          user_id: string
        }[]
      }
      platform_log: {
        Args: { _action: string; _details: Json }
        Returns: undefined
      }
      platform_request_work_transfer: {
        Args: {
          p_note?: string
          p_target_department: string
          p_work_item: string
        }
        Returns: boolean
      }
      platform_respond_work_transfer: {
        Args: {
          p_accept: boolean
          p_assignee?: string
          p_note?: string
          p_work_item: string
        }
        Returns: boolean
      }
      platform_update_work_item: {
        Args: {
          p_escalate?: boolean
          p_note?: string
          p_status: string
          p_work_item: string
        }
        Returns: boolean
      }
      platform_workflow_can_access: {
        Args: { p_department: string }
        Returns: boolean
      }
      publish_site: { Args: { p_tenant: string }; Returns: string }
      reconcile_smart_delivery_economic_freshness: {
        Args: never
        Returns: number
      }
      refresh_restaurant_table_status: {
        Args: { p_table: string; p_tenant: string }
        Returns: undefined
      }
      request_account_deletion: {
        Args: { p_confirmation: string }
        Returns: string
      }
      request_smart_delivery_refresh: {
        Args: { p_tenant_id: string }
        Returns: boolean
      }
      request_tenant_deletion: {
        Args: { p_confirmation: string; p_tenant: string }
        Returns: string
      }
      reserve_restaurant_order_ingredients: {
        Args: {
          p_items: Json
          p_order_id: string
          p_order_number: number
          p_tenant_id: string
        }
        Returns: undefined
      }
      restore_site_version: { Args: { p_version: string }; Returns: undefined }
      save_school_attendance: {
        Args: {
          p_class: string
          p_date: string
          p_entries: Json
          p_tenant: string
        }
        Returns: Json
      }
      save_smart_delivery_settings: {
        Args: {
          p_default_vehicle: string
          p_management_mode: string
          p_pricing_config: Json
          p_tenant_id: string
        }
        Returns: boolean
      }
      school_activate_academic_year: {
        Args: { p_tenant: string; p_year: string }
        Returns: Json
      }
      school_close_academic_year: {
        Args: { p_tenant: string; p_year: string }
        Returns: Json
      }
      school_close_all_expired_years: { Args: never; Returns: number }
      school_close_expired_years: {
        Args: { p_tenant: string }
        Returns: number
      }
      school_create_guardian: {
        Args: {
          p_code: string
          p_email: string
          p_full_name: string
          p_phone: string
          p_relationship: string
          p_student: string
          p_tenant: string
        }
        Returns: string
      }
      school_create_invoice: {
        Args: {
          p_currency: string
          p_due_date: string
          p_lines: Json
          p_notes?: string
          p_student: string
          p_tenant: string
        }
        Returns: Json
      }
      school_generate_report_cards: {
        Args: { p_class: string; p_period: string; p_tenant: string }
        Returns: Json
      }
      school_next_matricule: { Args: { p_tenant: string }; Returns: string }
      school_record_payment: {
        Args: {
          p_amount: number
          p_invoice: string
          p_method: string
          p_notes?: string
          p_reference?: string
          p_tenant: string
        }
        Returns: Json
      }
      sentinel_admin_overview: { Args: never; Returns: Json }
      set_platform_opportunity_status: {
        Args: { p_id: string; p_status: string }
        Returns: boolean
      }
      set_tenant_payment_secrets: {
        Args: {
          p_fedapay_public_key?: string
          p_fedapay_secret_key?: string
          p_tenant: string
        }
        Returns: boolean
      }
      slug_available: { Args: { p_slug: string }; Returns: boolean }
      submit_contact: {
        Args: {
          p_company: string
          p_email: string
          p_message: string
          p_name: string
          p_phone: string
          p_topic: string
        }
        Returns: undefined
      }
      submit_platform_opportunity: {
        Args: {
          p_cv_url?: string
          p_email: string
          p_experience?: string
          p_kind: string
          p_message?: string
          p_name: string
          p_organization?: string
          p_phone?: string
          p_role?: string
          p_website?: string
        }
        Returns: string
      }
      submit_request: {
        Args: {
          p_date: string
          p_email: string
          p_kind: string
          p_message: string
          p_name: string
          p_phone: string
          p_slug: string
        }
        Returns: undefined
      }
      submit_review: {
        Args: {
          p_author: string
          p_comment: string
          p_rating: number
          p_slug: string
        }
        Returns: undefined
      }
      support_add_business_minutes: {
        Args: { p_minutes: number; p_start: string }
        Returns: string
      }
      support_message_preview: { Args: { p_body: string }; Returns: string }
      tenant_features: { Args: { _tenant: string }; Returns: Json }
      tenant_live_message_quote: { Args: { p_quantity: number }; Returns: Json }
      tenant_message_notification_preview: {
        Args: { p_body: string }
        Returns: string
      }
      tenant_role: { Args: { _tenant: string }; Returns: string }
      update_driver_location: {
        Args: { p_lat: number; p_lng: number; p_order: string }
        Returns: undefined
      }
      verify_notification_dispatch_token: {
        Args: { p_token: string }
        Returns: boolean
      }
      write_audit: {
        Args: {
          _action: string
          _details: Json
          _entity: string
          _tenant: string
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "support"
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
  public: {
    Enums: {
      app_role: ["admin", "support"],
    },
  },
} as const
