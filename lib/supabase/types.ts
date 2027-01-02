// ============================================================================
// Hand-written to match supabase/migrations/*.sql. This is a stand-in —
// once you have a live Supabase project linked, replace this file by
// running:
//
//   npx supabase gen types typescript --linked > lib/supabase/types.ts
//
// That command talks to your actual database and will always be accurate;
// this file could drift from the SQL if the two are edited independently.
// ============================================================================

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          first_name: string | null;
          last_name: string | null;
          display_name: string | null;
          avatar_url: string | null;
          phone: string | null;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["profiles"]["Row"]> & { id: string };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Row"]>;
        Relationships: [];
      };
      organizations: {
        Row: { id: string; name: string; slug: string; status: string; created_at: string; updated_at: string };
        Insert: Partial<Database["public"]["Tables"]["organizations"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["organizations"]["Row"]>;
        Relationships: [];
      };
      farms: {
        Row: {
          id: string; organization_id: string; name: string; slug: string; farm_code: string;
          farm_type: string | null; location_name: string | null; address: string | null;
          latitude: number | null; longitude: number | null; status: string; order_counter: number;
          created_at: string; updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["farms"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["farms"]["Row"]>;
        Relationships: [];
      };
      farm_members: {
        Row: { id: string; farm_id: string; user_id: string; status: string; joined_at: string };
        Insert: Partial<Database["public"]["Tables"]["farm_members"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["farm_members"]["Row"]>;
        Relationships: [];
      };
      roles: {
        Row: { id: string; name: string; description: string | null };
        Insert: Partial<Database["public"]["Tables"]["roles"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["roles"]["Row"]>;
        Relationships: [];
      };
      species: {
        Row: { id: string; name: string };
        Insert: Partial<Database["public"]["Tables"]["species"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["species"]["Row"]>;
        Relationships: [];
      };
      breeds: {
        Row: { id: string; species_id: string; name: string };
        Insert: Partial<Database["public"]["Tables"]["breeds"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["breeds"]["Row"]>;
        Relationships: [];
      };
      animals: {
        Row: {
          id: string; farm_id: string; tag: string; species_id: string | null; breed_id: string | null;
          sex: string | null; date_of_birth: string | null; current_weight: number | null;
          weight_unit: string | null; location: string | null; status: string;
          created_at: string; updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["animals"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["animals"]["Row"]>;
        Relationships: [];
      };
      animal_events: {
        Row: {
          id: string; animal_id: string; farm_id: string; event_date: string; event_type: string;
          detail: string | null; recorded_by: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["animal_events"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["animal_events"]["Row"]>;
        Relationships: [];
      };
      crop_types: {
        Row: { id: string; name: string };
        Insert: Partial<Database["public"]["Tables"]["crop_types"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["crop_types"]["Row"]>;
        Relationships: [];
      };
      fields: {
        Row: {
          id: string; farm_id: string; code: string; name: string; area: number | null;
          area_unit: string | null; soil_type: string | null; irrigation_type: string | null;
          status: string; created_at: string; updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["fields"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["fields"]["Row"]>;
        Relationships: [];
      };
      field_history: {
        Row: { id: string; field_id: string; season: string; crop: string; outcome: string | null; created_at: string };
        Insert: Partial<Database["public"]["Tables"]["field_history"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["field_history"]["Row"]>;
        Relationships: [];
      };
      crop_cycles: {
        Row: {
          id: string; farm_id: string; field_id: string | null; crop_type_id: string | null; code: string;
          variety: string | null; season: string | null; planting_date: string | null;
          expected_harvest_date: string | null; area: string | null; status: string;
          created_at: string; updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["crop_cycles"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["crop_cycles"]["Row"]>;
        Relationships: [];
      };
      crop_activities: {
        Row: {
          id: string; crop_cycle_id: string; farm_id: string; activity_date: string;
          activity_type: string; detail: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["crop_activities"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["crop_activities"]["Row"]>;
        Relationships: [];
      };
      harvests: {
        Row: {
          id: string; farm_id: string; crop_cycle_id: string | null; code: string; harvest_date: string;
          quantity: number; unit: string; quality_grade: string | null; destination: string | null;
          recorded_by: string | null; status: string; created_at: string;
          review_note: string | null; reviewed_by: string | null; reviewed_at: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["harvests"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["harvests"]["Row"]>;
        Relationships: [];
      };
      veterinary_reports: {
        Row: {
          id: string; farm_id: string; animal_id: string; code: string; submitted_by: string | null;
          visit_date: string; reason: string | null; findings: string | null; diagnosis: string | null;
          treatment_plan: string | null; status: string; reviewed_by: string | null; reviewed_at: string | null;
          created_at: string; updated_at: string; review_note: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["veterinary_reports"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["veterinary_reports"]["Row"]>;
        Relationships: [];
      };
      diary_entries: {
        Row: {
          id: string; farm_id: string; author_id: string; entry_date: string; category: string; title: string; body: string;
          related_type: string | null; related_id: string | null; edited_at: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["diary_entries"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["diary_entries"]["Row"]>;
        Relationships: [];
      };
      attendance_records: {
        Row: { id: string; farm_id: string; user_id: string; clock_in: string; clock_out: string | null; source: string; created_by: string | null; created_at: string };
        Insert: Partial<Database["public"]["Tables"]["attendance_records"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["attendance_records"]["Row"]>;
        Relationships: [];
      };
      attendance_adjustments: {
        Row: {
          id: string; farm_id: string; record_id: string; actor_id: string | null; kind: string;
          old_clock_in: string | null; old_clock_out: string | null; new_clock_in: string; new_clock_out: string; reason: string; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["attendance_adjustments"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["attendance_adjustments"]["Row"]>;
        Relationships: [];
      };
      timesheets: {
        Row: {
          id: string; farm_id: string; user_id: string; week_start: string; code: string; status: string; total_minutes: number;
          submitted_at: string; review_note: string | null; reviewed_by: string | null; reviewed_at: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["timesheets"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["timesheets"]["Row"]>;
        Relationships: [];
      };
      approval_events: {
        Row: {
          id: string; farm_id: string; entity_type: string; entity_id: string; entity_code: string;
          event: string; actor_id: string | null; note: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["approval_events"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["approval_events"]["Row"]>;
        Relationships: [];
      };
      notification_preferences: {
        Row: { user_id: string; type_key: string; in_app: boolean; email: boolean; updated_at: string };
        Insert: Partial<Database["public"]["Tables"]["notification_preferences"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["notification_preferences"]["Row"]>;
        Relationships: [];
      };
      notification_types: {
        Row: { key: string; label: string; category: string; description: string; can_mute: boolean; sort_order: number };
        Insert: Partial<Database["public"]["Tables"]["notification_types"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["notification_types"]["Row"]>;
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string; farm_id: string; recipient_id: string; type_key: string; severity: string; title: string;
          body: string | null; entity_type: string | null; entity_id: string | null; link: string | null;
          actor_id: string | null; dedupe_key: string | null; read_at: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["notifications"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["notifications"]["Row"]>;
        Relationships: [];
      };
      user_preferences: {
        Row: { user_id: string; favourites: string[]; collapsed_groups: string[]; show_planned: boolean; updated_at: string };
        Insert: Partial<Database["public"]["Tables"]["user_preferences"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["user_preferences"]["Row"]>;
        Relationships: [];
      };
      vet_assignments: {
        Row: {
          id: string; farm_id: string; vet_user_id: string; animal_id: string; reason: string | null;
          due_date: string | null; status: string; assigned_by: string | null; created_at: string; completed_at: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["vet_assignments"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["vet_assignments"]["Row"]>;
        Relationships: [];
      };
      vet_report_attachments: {
        Row: {
          id: string; farm_id: string; report_id: string; path: string; file_name: string; mime_type: string;
          size_bytes: number; caption: string | null; uploaded_by: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["vet_report_attachments"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["vet_report_attachments"]["Row"]>;
        Relationships: [];
      };
      permissions: {
        Row: { key: string; module: string; action: string; description: string };
        Insert: Partial<Database["public"]["Tables"]["permissions"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["permissions"]["Row"]>;
        Relationships: [];
      };
      role_permissions: {
        Row: { role_id: string; permission_key: string };
        Insert: Partial<Database["public"]["Tables"]["role_permissions"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["role_permissions"]["Row"]>;
        Relationships: [];
      };
      farm_member_roles: {
        Row: { member_id: string; role_id: string; assigned_by: string | null; assigned_at: string };
        Insert: Partial<Database["public"]["Tables"]["farm_member_roles"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["farm_member_roles"]["Row"]>;
        Relationships: [];
      };
      media: {
        Row: {
          id: string; farm_id: string; bucket: string; path: string; file_name: string;
          mime_type: string; size_bytes: number; alt_text: string | null;
          uploaded_by: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["media"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["media"]["Row"]>;
        Relationships: [];
      };
      tasks: {
        Row: {
          id: string; farm_id: string; title: string; description: string | null; priority: string;
          status: string; start_date: string | null; due_date: string | null; created_by: string | null;
          completed_at: string | null; related_entity_type: string | null; related_entity_id: string | null;
          requires_verification: boolean; requires_evidence: boolean; submitted_by: string | null;
          submitted_at: string | null; verified_by: string | null; verified_at: string | null;
          rejection_note: string | null; recurrence_id: string | null; created_at: string; updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["tasks"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["tasks"]["Row"]>;
        Relationships: [];
      };
      task_assignees: {
        Row: { task_id: string; user_id: string; assigned_by: string | null; assigned_at: string };
        Insert: Partial<Database["public"]["Tables"]["task_assignees"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["task_assignees"]["Row"]>;
        Relationships: [];
      };
      task_events: {
        Row: { id: string; task_id: string; farm_id: string; actor: string | null; event: string; detail: string | null; created_at: string };
        Insert: Partial<Database["public"]["Tables"]["task_events"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["task_events"]["Row"]>;
        Relationships: [];
      };
      task_checklist_items: {
        Row: { id: string; task_id: string; label: string; done: boolean; done_by: string | null; done_at: string | null; sort_order: number; created_at: string };
        Insert: Partial<Database["public"]["Tables"]["task_checklist_items"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["task_checklist_items"]["Row"]>;
        Relationships: [];
      };
      task_attachments: {
        Row: { id: string; farm_id: string; task_id: string; kind: string; path: string; file_name: string; mime_type: string; size_bytes: number; uploaded_by: string | null; created_at: string };
        Insert: Partial<Database["public"]["Tables"]["task_attachments"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["task_attachments"]["Row"]>;
        Relationships: [];
      };
      task_recurrences: {
        Row: {
          id: string; farm_id: string; title: string; description: string | null; priority: string; frequency: string;
          weekday: number | null; day_of_month: number | null; start_date: string; end_date: string | null;
          assignee_ids: string[]; requires_verification: boolean; requires_evidence: boolean; checklist: string[];
          active: boolean; created_by: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["task_recurrences"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["task_recurrences"]["Row"]>;
        Relationships: [];
      };
      calendar_events: {
        Row: {
          id: string; farm_id: string; title: string; description: string | null; kind: string; starts_on: string;
          ends_on: string | null; start_time: string | null; end_time: string | null; location: string | null;
          created_by: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["calendar_events"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["calendar_events"]["Row"]>;
        Relationships: [];
      };
      inventory_items: {
        Row: {
          id: string; farm_id: string; sku: string; name: string; category: string; quantity: number;
          unit: string; reorder_level: number; location: string | null; created_at: string; updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["inventory_items"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["inventory_items"]["Row"]>;
        Relationships: [];
      };
      inventory_transactions: {
        Row: {
          id: string; farm_id: string; inventory_item_id: string; transaction_date: string;
          transaction_type: string; quantity_change: number; reference: string | null;
          reference_type: string | null; reference_id: string | null; created_by: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["inventory_transactions"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["inventory_transactions"]["Row"]>;
        Relationships: [];
      };
      product_categories: {
        Row: { id: string; slug: string; name: string; description: string | null };
        Insert: Partial<Database["public"]["Tables"]["product_categories"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["product_categories"]["Row"]>;
        Relationships: [];
      };
      harvest_stock_rules: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      harvest_batches: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      animal_records: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      flocks: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      flock_logs: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      farm_documents: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      contact_messages: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      app_errors: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      site_pages: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      site_page_versions: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      vouchers: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      product_reviews: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      return_requests: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      customer_messages: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      pickup_stations: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      delivery_zones: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      delivery_settings: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      customer_addresses: {
        Row: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Insert: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Update: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        Relationships: [];
      };
      products: {
        Row: {
          id: string; farm_id: string; slug: string; sku: string; name: string; category_id: string | null;
          price: number; unit: string; status: string; badge: string | null;
          description: string | null; price_on_request: boolean; low_stock_threshold: number; delivery_size: string; sale_price: number | null; sale_starts_at: string | null; sale_ends_at: string | null; variant_of: string | null; variant_label: string | null; published_at: string | null;
          created_at: string; updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["products"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["products"]["Row"]>;
        Relationships: [];
      };
      payments: {
        Row: {
          id: string; farm_id: string; order_id: string; reference: string; provider: string; amount_minor: number; currency: string;
          status: string; channel: string | null; paid_at: string | null; note: string | null; recorded_by: string | null;
          provider_payload: unknown; created_at: string; updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["payments"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["payments"]["Row"]>;
        Relationships: [];
      };
      order_events: {
        Row: { id: string; seq: number; farm_id: string; order_id: string; event: string; actor_id: string | null; note: string | null; created_at: string };
        Insert: Partial<Database["public"]["Tables"]["order_events"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["order_events"]["Row"]>;
        Relationships: [];
      };
      product_inventory_sources: {
        Row: { id: string; farm_id: string; product_id: string; inventory_item_id: string; units_per_product: number; created_at: string };
        Insert: Partial<Database["public"]["Tables"]["product_inventory_sources"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["product_inventory_sources"]["Row"]>;
        Relationships: [];
      };
      product_images: {
        Row: { id: string; farm_id: string; product_id: string; media_id: string; path: string; alt_text: string | null; sort_order: number; created_at: string };
        Insert: Partial<Database["public"]["Tables"]["product_images"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["product_images"]["Row"]>;
        Relationships: [];
      };
      customers: {
        Row: {
          id: string; farm_id: string; user_id: string | null; name: string; email: string;
          phone: string | null; location: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["customers"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["customers"]["Row"]>;
        Relationships: [];
      };
      orders: {
        Row: {
          id: string; farm_id: string; order_number: string; customer_id: string; order_date: string;
          delivery_method: string; delivery_fee: number; address: string | null; payment_status: string;
          status: string; created_at: string; updated_at: string;
          subtotal: number; total: number; currency: string; contact_name: string | null; contact_phone: string | null;
          notes: string | null; needs_attention: string | null; paid_at: string | null;
          delivery_option: string | null; delivery_details: Record<string, string> | null; eta_from: string | null; eta_to: string | null;
          contact_phone2: string | null; pickup_code: string | null; payment_method: string; discount: number; voucher_code: string | null; refunded_amount: number;
        };
        Insert: Partial<Database["public"]["Tables"]["orders"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["orders"]["Row"]>;
        Relationships: [];
      };
      order_items: {
        Row: {
          id: string; order_id: string; product_id: string | null; product_name_snapshot: string;
          quantity: number; unit_price: number; unit: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["order_items"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["order_items"]["Row"]>;
        Relationships: [];
      };
      suppliers: {
        Row: {
          id: string; farm_id: string; code: string; name: string; contact_person: string | null;
          phone: string | null; email: string | null; category: string | null; payment_terms: string | null;
          status: string; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["suppliers"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["suppliers"]["Row"]>;
        Relationships: [];
      };
      supplier_purchases: {
        Row: { id: string; supplier_id: string; farm_id: string; purchase_date: string; item: string; amount: number; created_at: string };
        Insert: Partial<Database["public"]["Tables"]["supplier_purchases"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["supplier_purchases"]["Row"]>;
        Relationships: [];
      };
      equipment: {
        Row: {
          id: string; farm_id: string; code: string; name: string; category: string | null;
          manufacturer: string | null; model: string | null; purchase_date: string | null;
          condition: string | null; location: string | null; status: string; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["equipment"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["equipment"]["Row"]>;
        Relationships: [];
      };
      maintenance_records: {
        Row: {
          id: string; equipment_id: string; farm_id: string; maintenance_date: string;
          maintenance_type: string; cost: number | null; notes: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["maintenance_records"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["maintenance_records"]["Row"]>;
        Relationships: [];
      };
      expenses: {
        Row: {
          id: string; farm_id: string; category: string; amount: number; expense_date: string;
          supplier_id: string | null; description: string | null; payment_method: string | null;
          created_by: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["expenses"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["expenses"]["Row"]>;
        Relationships: [];
      };
      income_records: {
        Row: {
          id: string; farm_id: string; category: string; amount: number; income_date: string;
          source: string | null; description: string | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["income_records"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["income_records"]["Row"]>;
        Relationships: [];
      };
      blog_posts: {
        Row: {
          id: string; farm_id: string | null; slug: string; title: string; category: string | null;
          excerpt: string | null; body: string | null; author_id: string | null; author_name: string | null; reading_time: string | null;
          status: string; published_at: string | null; created_at: string; updated_at: string;
          featured_image_path: string | null; featured_image_alt: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["blog_posts"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["blog_posts"]["Row"]>;
        Relationships: [];
      };
      audit_log: {
        Row: {
          id: string; farm_id: string | null; user_id: string | null; action: string; entity_type: string;
          entity_label: string; old_values: Record<string, unknown> | null;
          new_values: Record<string, unknown> | null; created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["audit_log"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["audit_log"]["Row"]>;
        Relationships: [];
      };
      settings: {
        Row: { id: string; farm_id: string; key: string; value: string | null; is_public: boolean; updated_at: string };
        Insert: Partial<Database["public"]["Tables"]["settings"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["settings"]["Row"]>;
        Relationships: [];
      };
    };
    Views: {
      approval_queue: {
        Row: {
          entity_type: string; entity_id: string; farm_id: string; code: string; summary: string | null;
          status: string; submitted_by: string | null; submitter_name: string | null; submitted_at: string;
          review_note: string | null; link: string; can_decide: boolean;
        };
        Relationships: [];
      };
    };
    Functions: {
      next_farm_code: {
        Args: { p_farm_id: string; p_prefix: string };
        Returns: string;
      };
      place_order: { Args: { p_items: unknown; p_address: string; p_option: string; p_station: string | null; p_notes: string }; Returns: unknown };
      begin_payment: { Args: { p_order: string }; Returns: unknown };
      confirm_payment: { Args: { p_reference: string; p_amount_minor: number; p_currency: string; p_channel: string; p_payload: unknown }; Returns: string };
      fail_payment: { Args: { p_reference: string; p_payload: unknown }; Returns: undefined };
      record_manual_payment: { Args: { p_order: string; p_method: string; p_note: string }; Returns: undefined };
      record_refund: { Args: { p_order: string; p_reason: string; p_restock: boolean }; Returns: undefined };
      cancel_my_order: { Args: { p_order: string }; Returns: undefined };
      get_my_order: { Args: { p_order: string }; Returns: unknown };
      get_checkout_options: { Args: Record<string, never>; Returns: unknown };
      expire_stale_orders: { Args: Record<string, never>; Returns: undefined };
      get_delivery_options: { Args: { p_items: unknown; p_region: string; p_city?: string }; Returns: unknown };
      get_my_delivery: { Args: { p_order: string }; Returns: unknown };
      get_public_variants: { Args: Record<string, never>; Returns: unknown };
      get_public_deals: { Args: Record<string, never>; Returns: unknown };
      get_checkout_rules: { Args: Record<string, never>; Returns: unknown };
      get_rating_summaries: { Args: Record<string, never>; Returns: unknown };
      get_product_reviews: { Args: { p_product: string }; Returns: unknown };
      can_review: { Args: { p_product: string }; Returns: unknown };
      submit_review: { Args: { p_product: string; p_rating: number; p_title: string; p_body: string }; Returns: unknown };
      moderate_review: { Args: { p_id: string; p_hidden: boolean; p_reply: string }; Returns: unknown };
      quote_voucher: { Args: { p_code: string; p_subtotal: number; p_fee: number }; Returns: unknown };
      apply_voucher: { Args: { p_order: string; p_code: string }; Returns: unknown };
      choose_pay_on_delivery: { Args: { p_order: string }; Returns: unknown };
      record_cod_collection: { Args: { p_order: string; p_method: string; p_note: string }; Returns: unknown };
      request_return: { Args: { p_order: string; p_reason: string; p_details: string; p_items: unknown }; Returns: unknown };
      decide_return: { Args: { p_id: string; p_action: string; p_note: string; p_restock: boolean }; Returns: unknown };
      claim_messages: { Args: { p_channels: string[]; p_limit: number }; Returns: unknown };
      finish_message: { Args: { p_id: string; p_ok: boolean; p_error: string }; Returns: unknown };
      get_my_order_extras: { Args: { p_order: string }; Returns: unknown };
      add_harvest_to_stock: { Args: { p_harvest: string; p_item: string; p_quantity: number; p_remember: boolean }; Returns: undefined };
      get_public_batch: { Args: { p_code: string }; Returns: unknown };
      get_public_product_batches: { Args: { p_product: string }; Returns: unknown };
      send_farm_reminders: { Args: Record<string, never>; Returns: number };
      submit_contact: { Args: { p_kind: string; p_name: string; p_phone: string; p_email: string; p_subject: string; p_message: string; p_key: string }; Returns: unknown };
      record_error: { Args: { p_message: string; p_path: string; p_digest: string }; Returns: undefined };
      track_order: { Args: { p_token: string }; Returns: unknown };
      track_lookup: { Args: { p_number: string; p_contact: string; p_key: string }; Returns: unknown };
      get_public_page: { Args: { p_slug: string }; Returns: unknown };
      get_footer_pages: { Args: Record<string, never>; Returns: unknown };
      get_public_products: {
        Args: { p_category?: string | null; p_slug?: string | null };
        Returns: {
          id: string; slug: string; name: string; description: string | null; price: number; price_on_request: boolean;
          unit: string; badge: string | null; category_slug: string | null; category_name: string | null;
          stock_status: string; available_quantity: number | null; images: { path: string; alt: string | null }[];
        }[];
      };
      get_public_categories: {
        Args: Record<string, never>;
        Returns: { slug: string; name: string; description: string | null; product_count: number }[];
      };
      get_product_stock: { Args: { p_product: string }; Returns: unknown };
      get_products_availability: { Args: { p_farm: string }; Returns: { product_id: string; available: number | null }[] };
      list_linkable_inventory: { Args: { p_farm: string }; Returns: { id: string; name: string; sku: string; unit: string }[] };
      add_product_image: { Args: { p_product: string; p_path: string; p_file_name: string; p_alt: string }; Returns: string };
      remove_product_image: { Args: { p_image: string }; Returns: string };
      set_primary_product_image: { Args: { p_image: string }; Returns: undefined };
      list_farm_team: {
        Args: { p_farm_id: string };
        Returns: {
          member_id: string; user_id: string; display_name: string; email: string | null;
          role_names: string[]; status: string; joined_at: string;
        }[];
      };
      add_farm_member: {
        Args: { p_farm_id: string; p_email: string; p_role_names: string[] };
        Returns: undefined;
      };
      set_member_roles: {
        Args: { p_member_id: string; p_role_names: string[] };
        Returns: undefined;
      };
      set_member_status: {
        Args: { p_member_id: string; p_status: string };
        Returns: undefined;
      };
      refresh_my_notifications: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      generate_recurring_tasks: {
        Args: { p_farm_id: string; p_horizon_days?: number };
        Returns: number;
      };
      clock_in: { Args: { p_farm: string }; Returns: string };
      clock_out: { Args: { p_farm: string }; Returns: string };
      submit_timesheet: { Args: { p_farm: string; p_week: string }; Returns: string };
      add_manual_attendance: { Args: { p_farm: string; p_user: string; p_in: string; p_out: string; p_reason: string }; Returns: string };
      adjust_attendance: { Args: { p_record: string; p_in: string; p_out: string; p_reason: string }; Returns: undefined };
      get_farm_overview: {
        Args: { p_farm: string };
        Returns: unknown;
      };
      my_access: {
        Args: { p_farm_id: string };
        Returns: { roles: string[]; permissions: string[] };
      };
      platform_set_farm_status: {
        Args: { p_farm_id: string; p_status: string };
        Returns: undefined;
      };
    };
  };
};
