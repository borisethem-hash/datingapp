-- Row Level Security
--
-- Design: every write goes through the Next.js server (service connection, RBAC enforced in code).
-- Browser clients holding the public anon key may only READ rows they are entitled to see,
-- which is what Supabase Realtime subscriptions rely on. No insert/update/delete policies exist
-- for anon/authenticated, and table privileges for writes are revoked as defence in depth.

do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    -- ENABLE (not FORCE): the server connection (table owner / BYPASSRLS) is the only writer.
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t.tablename);
  end loop;
end;
$$;

-- Public catalogue -----------------------------------------------------------
create policy categories_public_read on public.categories
  for select to anon, authenticated using (is_active or public.is_staff());

create policy creator_profiles_public_read on public.creator_profiles
  for select to anon, authenticated
  using (public.creator_is_public(id) or user_id = auth.uid() or public.is_staff());

create policy creator_images_public_read on public.creator_images
  for select to anon, authenticated
  using (public.creator_is_public(creator_id) or public.owns_creator(creator_id) or public.is_staff());

create policy creator_categories_public_read on public.creator_categories
  for select to anon, authenticated
  using (public.creator_is_public(creator_id) or public.owns_creator(creator_id) or public.is_staff());

create policy creator_status_public_read on public.creator_status
  for select to anon, authenticated
  using (public.creator_is_public(creator_id) or public.owns_creator(creator_id) or public.is_staff());

create policy creator_schedules_public_read on public.creator_schedules
  for select to anon, authenticated
  using (public.creator_is_public(creator_id) or public.owns_creator(creator_id) or public.is_staff());

create policy reviews_public_read on public.reviews
  for select to anon, authenticated
  using (status = 'published' or customer_id = auth.uid() or public.is_staff());

create policy announcements_read on public.announcements
  for select to authenticated using (published_at is not null and published_at <= now());

-- Own rows -------------------------------------------------------------------
create policy profiles_self_read on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_staff());

create policy user_roles_self_read on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.has_role('admin'));

create policy legal_consents_self_read on public.legal_consents
  for select to authenticated using (user_id = auth.uid());

create policy favorites_self_read on public.favorites
  for select to authenticated using (user_id = auth.uid());

create policy notifications_self_read on public.notifications
  for select to authenticated using (user_id = auth.uid());

create policy push_subscriptions_self_read on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());

create policy blocks_self_read on public.blocks
  for select to authenticated using (blocker_id = auth.uid());

create policy reports_self_read on public.reports
  for select to authenticated using (reporter_id = auth.uid() or public.is_staff());

create policy support_tickets_self_read on public.support_tickets
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

create policy moderation_actions_self_read on public.moderation_actions
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

create policy appeals_self_read on public.appeals
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- Call participants ------------------------------------------------------------
create policy call_requests_participant_read on public.call_requests
  for select to authenticated
  using (customer_id = auth.uid() or public.owns_creator(creator_id) or public.is_staff());

create policy call_sessions_participant_read on public.call_sessions
  for select to authenticated
  using (customer_id = auth.uid() or creator_user_id = auth.uid() or public.is_staff());

create policy call_events_participant_read on public.call_events
  for select to authenticated
  using (exists (
    select 1 from public.call_sessions s
    where s.id = session_id and (s.customer_id = auth.uid() or s.creator_user_id = auth.uid())
  ) or public.is_staff());

create policy call_intervals_participant_read on public.call_connection_intervals
  for select to authenticated
  using (exists (
    select 1 from public.call_sessions s
    where s.id = session_id and (s.customer_id = auth.uid() or s.creator_user_id = auth.uid())
  ) or public.is_staff());

create policy reservations_participant_read on public.reservations
  for select to authenticated
  using (customer_id = auth.uid() or creator_user_id = auth.uid() or public.is_staff());

-- Money: customers see their payments, creators see their own earnings ledger --------------
create policy payments_customer_read on public.payments
  for select to authenticated using (customer_id = auth.uid() or public.has_role('admin'));

create policy earnings_creator_read on public.earnings
  for select to authenticated using (public.owns_creator(creator_id) or public.has_role('admin'));

create policy ledger_creator_read on public.ledger_entries
  for select to authenticated using (public.owns_creator(creator_id) or public.has_role('admin'));

create policy payouts_creator_read on public.payouts
  for select to authenticated using (public.owns_creator(creator_id) or public.has_role('admin'));

create policy transfers_creator_read on public.transfers
  for select to authenticated using (public.owns_creator(creator_id) or public.has_role('admin'));

create policy connected_accounts_creator_read on public.connected_accounts
  for select to authenticated using (public.owns_creator(creator_id) or public.has_role('admin'));

create policy verifications_creator_read on public.verifications
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- Admin-only tables (no client access except admins) ---------------------------------
create policy refunds_admin_read on public.refunds
  for select to authenticated using (public.has_role('admin'));
create policy disputes_admin_read on public.disputes
  for select to authenticated using (public.has_role('admin'));
create policy payment_events_admin_read on public.payment_events
  for select to authenticated using (public.has_role('admin'));
create policy audit_logs_admin_read on public.audit_logs
  for select to authenticated using (public.has_role('admin'));
create policy webhook_events_admin_read on public.webhook_events
  for select to authenticated using (public.has_role('admin'));
create policy scheduled_jobs_admin_read on public.scheduled_jobs
  for select to authenticated using (public.has_role('admin'));
create policy analytics_events_admin_read on public.analytics_events
  for select to authenticated using (public.has_role('admin'));
create policy creator_invitations_admin_read on public.creator_invitations
  for select to authenticated using (public.has_role('admin'));
create policy platform_settings_admin_read on public.platform_settings
  for select to authenticated using (public.has_role('admin'));
-- rate_limits: RLS enabled, no policy => no client access at all.

-- The public card view exposes only nickname + avatar.
grant select on public.public_profile_cards to anon, authenticated;

-- Tables created later by this role must not be writable by API roles either.
alter default privileges in schema public revoke insert, update, delete, truncate on tables from anon, authenticated;
