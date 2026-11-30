-- Helper functions and triggers

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'categories', 'creator_profiles', 'creator_status', 'reservations', 'call_sessions',
    'payments', 'connected_accounts', 'payouts', 'earnings', 'transfers', 'refunds', 'disputes',
    'verifications', 'reviews', 'reports', 'appeals', 'support_tickets', 'announcements'
  ] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_set_updated_at', t);
  end loop;
end;
$$;

-- Create a profile + customer role whenever an auth user is created.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nickname text;
begin
  v_nickname := nullif(trim(coalesce(new.raw_user_meta_data ->> 'nickname', new.raw_user_meta_data ->> 'name', '')), '');
  if v_nickname is null then
    v_nickname := 'ユーザー';
  end if;
  insert into public.profiles (id, nickname)
  values (new.id, left(v_nickname, 30))
  on conflict (id) do nothing;
  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- RLS helpers. SECURITY DEFINER so policies can consult user_roles without recursion.
create or replace function public.has_role(p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = p_role
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('admin', 'moderator')
  );
$$;

create or replace function public.owns_creator(p_creator_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.creator_profiles
    where id = p_creator_id and user_id = auth.uid()
  );
$$;

create or replace function public.creator_is_public(p_creator_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.creator_profiles c
    join public.verifications v on v.creator_id = c.id
    join public.profiles p on p.id = c.user_id
    where c.id = p_creator_id
      and c.status = 'approved'
      and v.status = 'verified'
      and p.status = 'active'
  );
$$;

-- Ledger rows are append-only.
create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'ledger_entries is append-only';
end;
$$;

create trigger ledger_entries_append_only
  before update or delete on public.ledger_entries
  for each row execute function public.prevent_ledger_mutation();

-- Audit logs are append-only as well.
create trigger audit_logs_append_only
  before update or delete on public.audit_logs
  for each row execute function public.prevent_ledger_mutation();

-- Public, non-sensitive identity card (nickname + avatar only). Used for reviews and call partner display.
create or replace view public.public_profile_cards
with (security_invoker = false)
as
  select
    id,
    case when status = 'deleted' then '退会済みユーザー' else nickname end as nickname,
    case when status = 'deleted' then null else avatar_url end as avatar_url
  from public.profiles;

insert into public.platform_settings (id, settings) values (1, '{}'::jsonb) on conflict (id) do nothing;
