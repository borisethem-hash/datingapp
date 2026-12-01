-- Identity verification (本人確認書類), job leases, and transfer bookkeeping.

-- ---------------------------------------------------------------------------
-- 1. Identity verification by document review
-- ---------------------------------------------------------------------------
-- One row per submission. Images live in a PRIVATE bucket and are deleted after the retention
-- period; only the decision (and the verified date of birth) is kept afterwards.
create table public.identity_verifications (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  status           text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected', 'withdrawn')),
  -- 'external': verified before document review existed (e.g. by Stripe only).
  document_type    text not null check (document_type in (
                     'drivers_license', 'my_number_card', 'passport', 'residence_card', 'special_resident', 'external')),
  legal_name       text check (legal_name is null or char_length(legal_name) between 1 and 60),
  date_of_birth    date,
  front_path       text,
  back_path        text,
  selfie_path      text,
  rejection_reason text,
  reviewed_by      uuid references public.profiles (id) on delete set null,
  reviewed_at      timestamptz,
  images_purged_at timestamptz,
  ip_hash          text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- The back of a My Number card carries the individual number, which must never be collected.
  constraint identity_no_my_number_back check (document_type <> 'my_number_card' or back_path is null)
);
comment on table public.identity_verifications is 'Private. Server only: no API role can read it.';
create unique index identity_one_open_per_user on public.identity_verifications (user_id) where status = 'submitted';
create index identity_user_idx on public.identity_verifications (user_id, created_at desc);
create index identity_status_idx on public.identity_verifications (status, created_at);
create trigger identity_verifications_set_updated_at before update on public.identity_verifications
  for each row execute function public.set_updated_at();

alter table public.profiles add column identity_verified_at timestamptz;

alter table public.verifications drop constraint verifications_provider_check;
alter table public.verifications add constraint verifications_provider_check
  check (provider in ('stripe_connect', 'document', 'demo'));

-- Creators verified before this migration stay verified.
insert into public.identity_verifications (user_id, status, document_type, date_of_birth, reviewed_at, images_purged_at)
select v.user_id, 'approved', 'external', p.date_of_birth, coalesce(v.verified_at, now()), now()
from public.verifications v join public.profiles p on p.id = v.user_id
where v.status = 'verified';
update public.profiles p set identity_verified_at = coalesce(v.verified_at, now())
from public.verifications v where v.user_id = p.id and v.status = 'verified';

-- ---------------------------------------------------------------------------
-- 2. Job leases
-- ---------------------------------------------------------------------------
-- Session-level advisory locks do not work through a transaction pooler (the unlock may run on a
-- different backend and the lock is never released). A lease row with an expiry always frees itself.
create table public.job_locks (
  name         text primary key,
  holder       text not null,
  locked_until timestamptz not null
);

-- ---------------------------------------------------------------------------
-- 3. Transfers: reversals that the payment provider could not execute yet, and re-sent funds
-- ---------------------------------------------------------------------------
alter table public.transfers add column kind text not null default 'charge' check (kind in ('charge', 'reinstatement'));
alter table public.transfers add column pending_reversal integer not null default 0 check (pending_reversal >= 0);
alter table public.transfers add column dispute_id uuid references public.disputes (id) on delete restrict;
create index transfers_payment_idx on public.transfers (payment_id);
create index transfers_pending_idx on public.transfers (updated_at) where pending_reversal > 0;

-- Fees / identity filters used by the payout job and the admin console.
create index payouts_status_idx on public.payouts (status, created_at);
create index call_requests_customer_idx on public.call_requests (customer_id, created_at desc);
create index reports_reporter_idx on public.reports (reporter_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS: both new tables are server-only (RLS on, no policies, no write privileges)
-- ---------------------------------------------------------------------------
alter table public.identity_verifications enable row level security;
alter table public.job_locks enable row level security;
revoke all on public.identity_verifications from anon, authenticated;
revoke all on public.job_locks from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Data repair: JSON values that an earlier driver configuration stored as JSON strings
-- ---------------------------------------------------------------------------
update public.platform_settings set settings = (settings #>> '{}')::jsonb where jsonb_typeof(settings) = 'string';
update public.profiles set notification_prefs = (notification_prefs #>> '{}')::jsonb where jsonb_typeof(notification_prefs) = 'string';
update public.connected_accounts set requirements_due = (requirements_due #>> '{}')::jsonb where jsonb_typeof(requirements_due) = 'string';
update public.webhook_events set payload = (payload #>> '{}')::jsonb where jsonb_typeof(payload) = 'string';
