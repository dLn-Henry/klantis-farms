-- ============================================================================
-- 0025: Farm overview numbers (Phase 1H, the Farm Command Centre)
--
-- get_farm_overview(farm) returns every number the owner / manager home shows,
-- computed from the real records. Two safeguards:
--  * SECURITY INVOKER: row-level security applies to the person asking, so the
--    counts can never include rows they couldn't open.
--  * Each section is only present when the caller holds that module's view
--    permission (otherwise the key is simply absent, never zero), so the app
--    can't show a misleading "0" for something a role isn't allowed to see.
-- The meaning of each number lives here, in one place, and is tested:
--   animals.total      status not Sold / Deceased
--   animals.unwell     Sick or Quarantined
--   crops.active       cycle Planted / Growing / Harvesting
--   inventory.low      reorder level set, 0 < quantity <= reorder level
--   inventory.out      quantity <= 0
--   tasks.open         Pending / In Progress / Awaiting Verification
--   tasks.overdue      open and due before today
--   tasks.due_today    open and due today
--   tasks.awaiting_verification  (only for people who can verify)
--   orders.today       order_date is today, not cancelled
--   orders.to_fulfil   Pending / Confirmed / Processing
--   equipment.attention  not Operational
--   finance.*          this calendar month, plus the last six months
--   approvals.to_decide  items the caller may decide on (not their own)
-- Dates use the database's current_date (UTC, the same as Ghana).
-- Run after 0024.
-- ============================================================================

do $$
begin
  if to_regclass('public.approval_queue') is null then
    raise exception 'Run migration 0024 (approval centre) first, then run 0025.';
  end if;
end $$;

create or replace function get_farm_overview(p_farm uuid)
returns jsonb as $$
declare
  result jsonb := '{}'::jsonb;
  month_start date := date_trunc('month', current_date)::date;
begin
  if auth.uid() is null or not is_farm_member(p_farm) then
    return result;
  end if;

  if has_permission(p_farm, 'livestock.view') then
    result := result || jsonb_build_object('animals', (
      select jsonb_build_object(
        'total',  count(*) filter (where status not in ('Sold', 'Deceased')),
        'unwell', count(*) filter (where status in ('Sick', 'Quarantined')))
      from animals where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'crops.view') then
    result := result || jsonb_build_object('crops', (
      select jsonb_build_object('active', count(*) filter (where status in ('Planted', 'Growing', 'Harvesting')))
      from crop_cycles where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'inventory.view') then
    result := result || jsonb_build_object('inventory', (
      select jsonb_build_object(
        'items', count(*),
        'low',   count(*) filter (where reorder_level > 0 and quantity > 0 and quantity <= reorder_level),
        'out',   count(*) filter (where quantity <= 0))
      from inventory_items where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'tasks.view') then
    result := result || jsonb_build_object('tasks', (
      select jsonb_build_object(
        'open',      count(*) filter (where status in ('Pending', 'In Progress', 'Awaiting Verification')),
        'overdue',   count(*) filter (where status in ('Pending', 'In Progress', 'Awaiting Verification') and due_date < current_date),
        'due_today', count(*) filter (where status in ('Pending', 'In Progress', 'Awaiting Verification') and due_date = current_date),
        'awaiting_verification',
          case when has_permission(p_farm, 'tasks.verify') then count(*) filter (where status = 'Awaiting Verification') end)
      from tasks where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'orders.view') then
    result := result || jsonb_build_object('orders', (
      select jsonb_build_object(
        'today',     count(*) filter (where order_date = current_date and status <> 'Cancelled'),
        'to_fulfil', count(*) filter (where status in ('Pending', 'Confirmed', 'Processing')))
      from orders where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'equipment.view') then
    result := result || jsonb_build_object('equipment', (
      select jsonb_build_object('attention', count(*) filter (where status <> 'Operational'))
      from equipment where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'finance.view') then
    result := result || jsonb_build_object('finance', jsonb_build_object(
      'income_month',  (select coalesce(sum(amount), 0) from income_records where farm_id = p_farm and income_date >= month_start),
      'expense_month', (select coalesce(sum(amount), 0) from expenses where farm_id = p_farm and expense_date >= month_start),
      'months', (
        select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'income', i, 'expenses', e) order by m), '[]'::jsonb)
        from (
          select g.m,
                 (select coalesce(sum(amount), 0) from income_records where farm_id = p_farm and date_trunc('month', income_date) = g.m) as i,
                 (select coalesce(sum(amount), 0) from expenses where farm_id = p_farm and date_trunc('month', expense_date) = g.m) as e
          from generate_series(date_trunc('month', current_date) - interval '5 months', date_trunc('month', current_date), interval '1 month') as g(m)
        ) s)));
  end if;

  if has_permission(p_farm, 'veterinary.review') or has_permission(p_farm, 'harvests.approve') then
    result := result || jsonb_build_object('approvals', (
      select jsonb_build_object('to_decide', count(*) filter (where can_decide))
      from approval_queue where farm_id = p_farm));
  end if;

  return result;
end;
$$ language plpgsql stable security invoker set search_path = public, pg_temp;

revoke execute on function get_farm_overview(uuid) from public, anon;
grant execute on function get_farm_overview(uuid) to authenticated;
