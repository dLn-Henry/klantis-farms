-- ============================================================================
-- verify_schema.sql
--
-- Paste into the Supabase SQL Editor and run. It is READ-ONLY: it changes
-- nothing. It returns one row per PROBLEM it finds, so an EMPTY result
-- (plus the final 'OK' row) means your database matches the repo.
--
-- Generated from a database built by running migrations 0001-0016 in order.
-- When you add a migration that creates a table / function / trigger, add it
-- to the lists below (BUILD_LOG.md says so too).
-- ============================================================================
with
expected_tables(name) as (values
    ('inventory_reservations'),
    ('order_events'),
    ('delivery_zones'),
    ('pickup_stations'),
    ('delivery_settings'),
    ('customer_addresses'),
    ('vouchers'),
    ('site_pages'),
    ('site_page_versions'),
    ('rate_hits'),
    ('contact_messages'),
    ('app_errors'),
    ('farm_documents'),
    ('animal_records'),
    ('flocks'),
    ('flock_logs'),
    ('harvest_batches'),
    ('harvest_stock_rules'),
    ('product_reviews'),
    ('return_requests'),
    ('customer_messages'),
    ('payments'),
    ('product_images'),
    ('product_inventory_sources'),
    ('attendance_adjustments'),
    ('attendance_records'),
    ('diary_entries'),
    ('timesheets'),
    ('approval_events'),
    ('notification_preferences'),
    ('notification_types'),
    ('notifications'),
    ('animal_events'),
    ('animals'),
    ('audit_log'),
    ('blog_posts'),
    ('breeds'),
    ('calendar_events'),
    ('crop_activities'),
    ('crop_cycles'),
    ('crop_types'),
    ('customers'),
    ('equipment'),
    ('expenses'),
    ('farm_code_counters'),
    ('farm_member_roles'),
    ('farm_members'),
    ('farms'),
    ('field_history'),
    ('fields'),
    ('harvests'),
    ('income_records'),
    ('inventory_items'),
    ('inventory_transactions'),
    ('maintenance_records'),
    ('media'),
    ('order_items'),
    ('orders'),
    ('organizations'),
    ('permissions'),
    ('platform_admins'),
    ('product_categories'),
    ('products'),
    ('profiles'),
    ('role_permissions'),
    ('roles'),
    ('settings'),
    ('species'),
    ('supplier_purchases'),
    ('suppliers'),
    ('task_assignees'),
    ('task_attachments'),
    ('task_checklist_items'),
    ('task_events'),
    ('task_recurrences'),
    ('tasks'),
    ('user_preferences'),
    ('vet_assignments'),
    ('vet_report_attachments'),
    ('veterinary_reports')
),
expected_functions(sig) as (values
    ('begin_payment(p_order uuid)'),
    ('cancel_my_order(p_order uuid)'),
    ('confirm_payment(p_reference text, p_amount_minor bigint, p_currency text, p_channel text, p_payload jsonb)'),
    ('expire_stale_orders()'),
    ('fail_payment(p_reference text, p_payload jsonb)'),
    ('get_checkout_options()'),
    ('get_my_order(p_order uuid)'),
    ('guard_inventory_transaction()'),
    ('guard_order()'),
    ('guard_order_item()'),
    ('log_order_event()'),
    ('mark_order_paid(p_order uuid)'),
    ('order_records_immutable()'),
    ('order_stock_needs(p_order uuid)'),
    ('place_order(p_items jsonb, p_address uuid, p_option text, p_station uuid, p_notes text)'),
    ('get_delivery_options(p_items jsonb, p_region text, p_city text)'),
    ('get_my_delivery(p_order uuid)'),
    ('track_order(p_token text)'),
    ('track_lookup(p_number text, p_contact text, p_key text)'),
    ('get_public_page(p_slug text)'),
    ('get_footer_pages()'),
    ('submit_contact(p_kind text, p_name text, p_phone text, p_email text, p_subject text, p_message text, p_key text)'),
    ('record_error(p_message text, p_path text, p_digest text)'),
    ('send_farm_reminders()'),
    ('get_public_batch(p_code text)'),
    ('get_public_product_batches(p_product uuid)'),
    ('add_harvest_to_stock(p_harvest uuid, p_item uuid, p_quantity numeric, p_remember boolean)'),
    ('choose_pay_on_delivery(p_order uuid)'),
    ('record_cod_collection(p_order uuid, p_method text, p_note text)'),
    ('quote_voucher(p_code text, p_subtotal numeric, p_fee numeric)'),
    ('apply_voucher(p_order uuid, p_code text)'),
    ('submit_review(p_product uuid, p_rating integer, p_title text, p_body text)'),
    ('moderate_review(p_id uuid, p_hidden boolean, p_reply text)'),
    ('request_return(p_order uuid, p_reason text, p_details text, p_items jsonb)'),
    ('decide_return(p_id uuid, p_action text, p_note text, p_restock boolean)'),
    ('claim_messages(p_channels text[], p_limit integer)'),
    ('finish_message(p_id uuid, p_ok boolean, p_error text)'),
    ('get_my_order_extras(p_order uuid)'),
    ('recalc_order_totals()'),
    ('record_manual_payment(p_order uuid, p_method text, p_note text)'),
    ('record_refund(p_order uuid, p_reason text, p_restock boolean)'),
    ('release_on_cancel()'),
    ('reserve_order_stock(p_order uuid)'),
    ('add_product_image(p_product uuid, p_path text, p_file_name text, p_alt text)'),
    ('get_product_stock(p_product uuid)'),
    ('get_products_availability(p_farm uuid)'),
    ('get_public_categories()'),
    ('get_public_products(p_category text, p_slug text)'),
    ('guard_product()'),
    ('guard_product_source()'),
    ('list_linkable_inventory(p_farm uuid)'),
    ('remove_product_image(p_image uuid)'),
    ('set_primary_product_image(p_image uuid)'),
    ('add_manual_attendance(p_farm uuid, p_user uuid, p_in timestamp with time zone, p_out timestamp with time zone, p_reason text)'),
    ('adjust_attendance(p_record uuid, p_in timestamp with time zone, p_out timestamp with time zone, p_reason text)'),
    ('attendance_adjustments_immutable()'),
    ('check_shift_times(p_farm uuid, p_user uuid, p_in timestamp with time zone, p_out timestamp with time zone, p_exclude uuid)'),
    ('clock_in(p_farm uuid)'),
    ('clock_out(p_farm uuid)'),
    ('guard_diary_entry()'),
    ('guard_timesheet()'),
    ('notify_diary_incident()'),
    ('notify_timesheet()'),
    ('submit_timesheet(p_farm uuid, p_week date)'),
    ('week_is_locked(p_farm uuid, p_user uuid, p_at timestamp with time zone)'),
    ('week_start_of(d date)'),
    ('get_farm_overview(p_farm uuid)'),
    ('approval_events_immutable()'),
    ('log_approval_event()'),
    ('guard_notification_preference()'),
    ('guard_notification_update()'),
    ('notify(p_farm uuid, p_recipient uuid, p_type text, p_severity text, p_title text, p_body text, p_entity_type text, p_entity_id uuid, p_link text, p_actor uuid, p_dedupe text, p_once boolean)'),
    ('notify_harvest()'),
    ('notify_permission_holders(p_farm uuid, p_perm text, p_exclude uuid, p_type text, p_severity text, p_title text, p_body text, p_entity_type text, p_entity_id uuid, p_link text, p_actor uuid, p_dedupe text)'),
    ('notify_stock_level()'),
    ('notify_task_assigned()'),
    ('notify_task_status()'),
    ('notify_vet_assignment()'),
    ('notify_vet_report()'),
    ('refresh_my_notifications()'),
    ('add_farm_member(p_farm_id uuid, p_email text, p_role_names text[])'),
    ('apply_inventory_transaction()'),
    ('audit_vet_assignment()'),
    ('can_add_task_evidence(p_task uuid)'),
    ('can_edit_vet_report_files(p_report uuid)'),
    ('can_manage_task(p_task uuid)'),
    ('can_view_task(p_task uuid)'),
    ('can_view_vet_report_files(p_report uuid)'),
    ('complete_vet_assignment_on_report()'),
    ('farm_has_other_active_owner(p_farm_id uuid, p_excluding_member uuid)'),
    ('generate_recurring_tasks(p_farm_id uuid, p_horizon_days integer)'),
    ('guard_blog_featured_image()'),
    ('guard_blog_post()'),
    ('guard_checklist_item()'),
    ('guard_harvest_approval()'),
    ('guard_harvest_insert()'),
    ('guard_inventory_transaction()'),
    ('guard_media_in_use()'),
    ('guard_media_update()'),
    ('guard_member_keeps_a_role()'),
    ('guard_same_farm_reference()'),
    ('guard_settings()'),
    ('guard_task_assignee()'),
    ('guard_task_attachment_count()'),
    ('guard_task_insert()'),
    ('guard_task_recurrence()'),
    ('guard_task_update()'),
    ('guard_user_preferences()'),
    ('guard_vet_assignment()'),
    ('guard_vet_attachment_count()'),
    ('guard_vet_report_insert()'),
    ('guard_vet_report_review()'),
    ('handle_new_user()'),
    ('has_farm_role(target_farm_id uuid, allowed_role_names text[])'),
    ('has_permission(target_farm_id uuid, perm text)'),
    ('is_assigned_animal(p_animal uuid)'),
    ('is_farm_member(target_farm_id uuid)'),
    ('is_platform_admin()'),
    ('is_task_assignee(p_task uuid)'),
    ('list_farm_team(p_farm_id uuid)'),
    ('log_audit_event()'),
    ('log_task_event(p_task uuid, p_farm uuid, p_event text, p_detail text)'),
    ('log_vet_report_review()'),
    ('my_access(p_farm_id uuid)'),
    ('next_farm_code(p_farm_id uuid, p_prefix text)'),
    ('platform_set_farm_status(p_farm_id uuid, p_status text)'),
    ('resolve_role_ids(p_role_names text[])'),
    ('safe_author_name(p_user uuid)'),
    ('set_member_roles(p_member_id uuid, p_role_names text[])'),
    ('set_member_status(p_member_id uuid, p_status text)'),
    ('set_task_completed_at()'),
    ('storage_path_farm(p_name text)'),
    ('storage_path_report(p_name text)'),
    ('task_assignee_history_trigger()'),
    ('task_evidence_history_trigger()'),
    ('task_history_trigger()')
),
expected_triggers(name) as (values
    ('order_events.order_events_no_change'),
    ('order_items.order_items_guard'),
    ('order_items.order_items_totals'),
    ('orders.orders_event_log'),
    ('orders.orders_guard'),
    ('orders.orders_release_reservations'),
    ('product_inventory_sources.product_sources_guard'),
    ('products.audit_products'),
    ('products.products_guard'),
    ('attendance_adjustments.attendance_adjustments_no_change'),
    ('diary_entries.audit_diary_entries'),
    ('diary_entries.diary_entries_guard'),
    ('diary_entries.diary_entries_notify'),
    ('timesheets.audit_timesheets'),
    ('timesheets.timesheets_approval_log'),
    ('timesheets.timesheets_guard'),
    ('timesheets.timesheets_notify'),
    ('approval_events.approval_events_no_update'),
    ('harvests.harvests_approval_log'),
    ('veterinary_reports.veterinary_reports_approval_log'),
    ('harvests.harvests_notify'),
    ('inventory_items.inventory_items_notify'),
    ('notification_preferences.notification_preferences_guard'),
    ('notifications.notifications_guard_update'),
    ('task_assignees.task_assignees_notify'),
    ('tasks.tasks_notify_status'),
    ('vet_assignments.vet_assignments_notify'),
    ('veterinary_reports.veterinary_reports_notify'),
    ('animal_events.guard_ref_animal_events'),
    ('animals.audit_animals'),
    ('blog_posts.audit_blog_posts'),
    ('blog_posts.guard_blog_featured_image_trigger'),
    ('blog_posts.guard_blog_post'),
    ('calendar_events.audit_calendar_events'),
    ('crop_activities.guard_ref_crop_activities'),
    ('crop_cycles.audit_crop_cycles'),
    ('crop_cycles.guard_ref_crop_cycles'),
    ('equipment.audit_equipment'),
    ('expenses.audit_expenses'),
    ('expenses.guard_ref_expenses'),
    ('farm_member_roles.guard_member_keeps_a_role_trigger'),
    ('harvests.audit_harvests'),
    ('harvests.guard_harvest_approval_trigger'),
    ('harvests.guard_harvest_insert_trigger'),
    ('harvests.guard_ref_harvests'),
    ('income_records.audit_income'),
    ('inventory_transactions.audit_inventory_tx'),
    ('inventory_transactions.guard_inventory_transaction_trigger'),
    ('inventory_transactions.guard_ref_inv_transactions'),
    ('inventory_transactions.on_inventory_transaction_insert'),
    ('maintenance_records.audit_maintenance'),
    ('maintenance_records.guard_ref_maintenance'),
    ('media.audit_media'),
    ('media.guard_media_in_use_trigger'),
    ('media.guard_media_update_trigger'),
    ('orders.audit_orders'),
    ('orders.guard_ref_orders'),
    ('settings.guard_settings_trigger'),
    ('supplier_purchases.guard_ref_supplier_purch'),
    ('suppliers.audit_suppliers'),
    ('task_assignees.guard_task_assignee_trigger'),
    ('task_assignees.task_assignee_history_trigger'),
    ('task_attachments.guard_task_attachment_count_trigger'),
    ('task_attachments.task_evidence_history_trigger'),
    ('task_checklist_items.guard_checklist_item_trigger'),
    ('task_recurrences.guard_task_recurrence_trigger'),
    ('tasks.audit_tasks'),
    ('tasks.guard_task_insert_trigger'),
    ('tasks.guard_task_update_trigger'),
    ('tasks.set_task_completed_at_trigger'),
    ('tasks.task_history_trigger'),
    ('user_preferences.guard_user_preferences_trigger'),
    ('vet_assignments.audit_vet_assignments'),
    ('vet_assignments.guard_vet_assignment_trigger'),
    ('vet_report_attachments.guard_vet_attachment_count_trigger'),
    ('veterinary_reports.complete_vet_assignment_trigger'),
    ('veterinary_reports.guard_ref_vet_reports'),
    ('veterinary_reports.guard_vet_report_insert_trigger'),
    ('veterinary_reports.guard_vet_report_review_trigger'),
    ('veterinary_reports.on_vet_report_status_change')
),
expected_columns(tbl, col) as (values
    ('settings','is_public'),
    ('blog_posts','featured_image_path'),
    ('blog_posts','featured_image_alt'),
    ('blog_posts','author_name')
),
have_tables as (select tablename as name, rowsecurity from pg_tables where schemaname = 'public'),
have_functions as (
  select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as sig
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
),
have_triggers as (
  select c.relname || '.' || t.tgname as name
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and not t.tgisinternal
),
problems as (
  select 'MISSING TABLE' as kind, e.name as detail
    from expected_tables e where e.name not in (select name from have_tables)
  union all
  select 'MISSING STORAGE BUCKET', b.id
    from (values ('site-media'), ('private-media'), ('vet-reports'), ('task-files')) b(id)
    where not exists (select 1 from storage.buckets sb where sb.id = b.id)
  union all
  select 'RLS DISABLED', h.name
    from have_tables h where not h.rowsecurity
  union all
  select 'MISSING FUNCTION', e.sig
    from expected_functions e where e.sig not in (select sig from have_functions)
  union all
  select 'MISSING TRIGGER', e.name
    from expected_triggers e where e.name not in (select name from have_triggers)
  union all
  select 'MISSING COLUMN', e.tbl || '.' || e.col
    from expected_columns e
    where not exists (select 1 from information_schema.columns c
                      where c.table_schema = 'public' and c.table_name = e.tbl and c.column_name = e.col)
  union all
  -- Permission-matrix invariants: these catch a bad edit to role_permissions.
  select 'ROLE HAS NO PERMISSIONS', r.name
    from roles r where not exists (select 1 from role_permissions rp where rp.role_id = r.id)
  union all
  select 'FARM OWNER MISSING PERMISSION', p.key
    from permissions p
    where not exists (select 1 from role_permissions rp join roles r on r.id = rp.role_id
                      where r.name = 'Farm Owner' and rp.permission_key = p.key)
  union all
  select 'NON-OWNER CAN ASSIGN ROLES', r.name
    from role_permissions rp join roles r on r.id = rp.role_id
    where rp.permission_key = 'team.assign_roles' and r.name <> 'Farm Owner'
  union all
  -- Sensitive-boundary invariants (0019): catches someone loosening a role.
  select 'MEDIA ACCESS TOO WIDE', r.name || ' has ' || rp.permission_key
    from role_permissions rp join roles r on r.id = rp.role_id
    where rp.permission_key like 'media.%' and r.name not in ('Farm Owner', 'Farm Manager')
  union all
  select 'VETERINARIAN TOO WIDE', rp.permission_key
    from role_permissions rp join roles r on r.id = rp.role_id
    where r.name = 'Veterinarian'
      and rp.permission_key not in ('veterinary.create', 'veterinary.edit', 'livestock.view_assigned', 'tasks.view_own', 'tasks.complete', 'calendar.view')
  union all
  -- Notifications (0023): clients must never be able to create one, and the
  -- internal creators must not be callable from the API.
  select 'NOTIFICATIONS INSERTABLE BY CLIENT', polname::text
    from pg_policy where polrelid = 'public.notifications'::regclass and polcmd in ('a', '*')
  union all
  select 'NOTIFY CALLABLE BY CLIENT', p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('notify', 'notify_permission_holders')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
  union all
  -- Commerce (0029): money moves only through the server and the order functions.
  select 'PAYMENT RECORDS WRITABLE BY CLIENT', polname::text
    from pg_policy where polrelid in ('public.payments'::regclass, 'public.order_events'::regclass, 'public.inventory_reservations'::regclass)
      and polcmd in ('a', 'w', 'd', '*')
  union all
  select 'PAYMENT CONFIRMATION CALLABLE BY CLIENT', p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('confirm_payment', 'fail_payment', 'mark_order_paid', 'reserve_order_stock', 'order_stock_needs')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
  union all
  select 'PAYMENT CONFIRMATION NOT AVAILABLE TO THE SERVER', p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('confirm_payment', 'fail_payment')
      and not has_function_privilege('service_role', p.oid, 'execute')
  union all
  select 'ORDER FUNCTION CALLABLE BY ANON', p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('place_order', 'begin_payment', 'record_manual_payment', 'record_refund', 'cancel_my_order', 'get_my_order', 'expire_stale_orders')
      and has_function_privilege('anon', p.oid, 'execute')
  union all
  -- Products (0028): the public reads ONLY through the catalogue functions, never the table.
  select 'PRODUCTS POLICY WITHOUT A PERMISSION CHECK', polname::text
    from pg_policy where polrelid = 'public.products'::regclass and polcmd in ('r', '*')
      and coalesce(pg_get_expr(polqual, polrelid), 'true') !~ '(has_permission|is_farm_member|has_farm_role)'
  union all
  select 'PRODUCT PHOTOS WRITABLE BY CLIENT', polname::text
    from pg_policy where polrelid = 'public.product_images'::regclass and polcmd in ('a', 'w', 'd', '*')
  union all
  select 'PRODUCT FUNCTION CALLABLE BY ANON', p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('add_product_image', 'remove_product_image', 'set_primary_product_image', 'get_product_stock', 'get_products_availability', 'list_linkable_inventory')
      and has_function_privilege('anon', p.oid, 'execute')
  union all
  -- Workforce (0026/0027): hours can only be written through the functions, and the
  -- diary is a record that can't be deleted.
  select 'ATTENDANCE WRITABLE BY CLIENT', polname::text
    from pg_policy where polrelid in ('public.attendance_records'::regclass, 'public.attendance_adjustments'::regclass)
      and polcmd in ('a', 'w', 'd', '*')
  union all
  select 'TIMESHEET INSERTABLE/DELETABLE BY CLIENT', polname::text
    from pg_policy where polrelid = 'public.timesheets'::regclass and polcmd in ('a', 'd', '*')
  union all
  select 'DIARY DELETABLE BY CLIENT', polname::text
    from pg_policy where polrelid = 'public.diary_entries'::regclass and polcmd in ('d', '*')
  union all
  select 'INTERNAL WORKFORCE FUNCTION CALLABLE BY CLIENT', p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('week_is_locked', 'check_shift_times')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
  union all
  select 'CLOCK FUNCTION CALLABLE BY ANON', p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('clock_in', 'clock_out', 'submit_timesheet', 'add_manual_attendance', 'adjust_attendance')
      and has_function_privilege('anon', p.oid, 'execute')
  union all
  -- Approval history (0024): append-only, and the queue must respect row-level security.
  select 'APPROVAL HISTORY WRITABLE BY CLIENT', polname::text
    from pg_policy where polrelid = 'public.approval_events'::regclass and polcmd in ('a', 'w', 'd', '*')
  union all
  select 'APPROVAL QUEUE NOT SECURITY INVOKER', 'approval_queue'
    from pg_class c where c.relname = 'approval_queue' and c.relkind = 'v'
      and not coalesce((select 'security_invoker=true' = any (c.reloptions)), false)
  union all
  -- SECURITY DEFINER functions callable by anonymous visitors. Only the
  -- membership/permission helpers are allowed to be (see BUILD_LOG.md).
  select 'ANON CAN EXECUTE', p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype
      and has_function_privilege('anon', p.oid, 'execute')
      and p.proname not in ('is_farm_member', 'has_farm_role', 'has_permission', 'is_platform_admin', 'is_assigned_animal', 'is_task_assignee', 'get_public_products', 'get_public_categories', 'get_checkout_options', 'get_delivery_options', 'track_order', 'get_public_page', 'get_footer_pages', 'get_public_batch', 'get_public_product_batches', 'get_public_variants', 'get_public_deals', 'get_checkout_rules', 'get_product_reviews', 'get_rating_summaries')
)
select kind, detail from problems
union all
select 'OK', 'No problems found -- database matches the repo.'
  where not exists (select 1 from problems)
order by 1, 2;

-- If the app still says a function is "not found in the schema cache" AFTER
-- this reports OK, the API layer is holding a stale copy. Run this once:
--
--   notify pgrst, 'reload schema';
