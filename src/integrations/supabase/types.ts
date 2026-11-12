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
        Relationships: []
      }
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
      delivery_zones: {
        Row: {
          active: boolean
          fee: number
          id: string
          min_order: number
          name: string
          tenant_id: string
        }
        Insert: {
          active?: boolean
          fee?: number
          id?: string
          min_order?: number
          name: string
          tenant_id: string
        }
        Update: {
          active?: boolean
          fee?: number
          id?: string
          min_order?: number
          name?: string
          tenant_id?: string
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
      dining_tables: {
        Row: {
          id: string
          label: string
          seats: number
          tenant_id: string
        }
        Insert: {
          id?: string
          label: string
          seats?: number
          tenant_id: string
        }
        Update: {
          id?: string
          label?: string
          seats?: number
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
          id: string
          role: string
          tenant_id: string
          token: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          created_by: string
          email: string
          id?: string
          role: string
          tenant_id: string
          token?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          created_by?: string
          email?: string
          id?: string
          role?: string
          tenant_id?: string
          token?: string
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
      orders: {
        Row: {
          commission_amount: number
          commission_rate: number
          created_at: string
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          delivery_address: string | null
          delivery_fee: number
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
          net_amount: number | null
          notes: string | null
          number: number
          payment_method: string | null
          payment_mode: string | null
          payment_flow: string
          payment_reference: string | null
          payment_status: string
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
          commission_amount?: number
          commission_rate?: number
          created_at?: string
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          delivery_address?: string | null
          delivery_fee?: number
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
          net_amount?: number | null
          notes?: string | null
          number: number
          payment_method?: string | null
          payment_mode?: string | null
          payment_flow?: string
          payment_reference?: string | null
          payment_status?: string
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
          commission_amount?: number
          commission_rate?: number
          created_at?: string
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          delivery_address?: string | null
          delivery_fee?: number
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
          net_amount?: number | null
          notes?: string | null
          number?: number
          payment_method?: string | null
          payment_mode?: string | null
          payment_reference?: string | null
          payment_status?: string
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
      platform_settings: {
        Row: {
          id: number
          maintenance: boolean
          maintenance_message: string | null
          payment_methods: Json
          updated_at: string
        }
        Insert: {
          id?: number
          maintenance?: boolean
          maintenance_message?: string | null
          payment_methods?: Json
          updated_at?: string
        }
        Update: {
          id?: number
          maintenance?: boolean
          maintenance_message?: string | null
          payment_methods?: Json
          updated_at?: string
        }
        Relationships: []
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
      my_tenants_for_selection: {
        Args: never
        Returns: {
          id: string
          name: string
          plan_code: string | null
          role: string
          sector: string
          slug: string
        }[]
      }
      accept_invitation: { Args: { p_token: string }; Returns: Json }
      admin_delete_tenant: { Args: { p_tenant: string }; Returns: undefined }
      admin_grant_plan: {
        Args: { p_days: number; p_plan: string; p_tenant: string }
        Returns: undefined
      }
      admin_overview: { Args: never; Returns: Json }
      admin_set_admin: {
        Args: { p_on: boolean; p_user: string }
        Returns: undefined
      }
      admin_set_tenant_status: {
        Args: { p_reason: string; p_status: string; p_tenant: string }
        Returns: undefined
      }
      admin_users: { Args: never; Returns: Json }
      claim_platform_admin: { Args: never; Returns: boolean }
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
      driver_set_status: {
        Args: { p_order: string; p_status: string }
        Returns: undefined
      }
      effective_plan: { Args: { _tenant: string }; Returns: string }
      get_order_tracking: { Args: { p_token: string }; Returns: Json }
      get_public_site: { Args: { p_slug: string }; Returns: Json }
      get_student_portal: {
        Args: { p_code: string; p_matricule: string; p_slug: string }
        Returns: Json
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
      is_tenant_member: { Args: { _tenant: string }; Returns: boolean }
      list_public_slugs: {
        Args: never
        Returns: {
          published_at: string
          slug: string
        }[]
      }
      log_action: {
        Args: { p_action: string; p_details: Json; p_tenant: string }
        Returns: undefined
      }
      my_driver_orders: {
        Args: never
        Returns: {
          commission_amount: number
          commission_rate: number
          created_at: string
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          delivery_address: string | null
          delivery_fee: number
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
          net_amount: number | null
          notes: string | null
          number: number
          payment_method: string | null
          payment_mode: string | null
          payment_reference: string | null
          payment_status: string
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
      place_order: {
        Args: {
          p_address: string
          p_email: string
          p_items: Json
          p_lat: number
          p_lng: number
          p_name: string
          p_notes: string
          p_phone: string
          p_promo: string
          p_slug: string
          p_table: string
          p_type: string
          p_zone: string
        }
        Returns: Json
      }
      platform_log: {
        Args: { _action: string; _details: Json }
        Returns: undefined
      }
      publish_site: { Args: { p_tenant: string }; Returns: string }
      restore_site_version: { Args: { p_version: string }; Returns: undefined }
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
      tenant_features: { Args: { _tenant: string }; Returns: Json }
      tenant_role: { Args: { _tenant: string }; Returns: string }
      update_driver_location: {
        Args: { p_lat: number; p_lng: number; p_order: string }
        Returns: undefined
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
