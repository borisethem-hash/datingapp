-- TalkRoom core schema
-- All timestamps are stored as timestamptz (UTC). All money is integer JPY.
-- Status columns use text + CHECK constraints (easier to evolve than enums).

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------------
-- Users / roles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  nickname           text not null check (char_length(nickname) between 1 and 30),
  avatar_url         text,
  bio                text check (bio is null or char_length(bio) <= 500),
  date_of_birth      date,
  status             text not null default 'active'
                     check (status in ('active', 'suspended', 'banned', 'deleted')),
  suspended_until    timestamptz,
  is_demo            boolean not null default false,
  terms_accepted_at  timestamptz,
  age_confirmed_at   timestamptz,
  notification_prefs jsonb not null default '{}'::jsonb,
  stripe_customer_id text unique,
  no_show_count      integer not null default 0 check (no_show_count >= 0),
  late_cancel_count  integer not null default 0 check (late_cancel_count >= 0),
  last_seen_at       timestamptz,
  deleted_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
comment on column public.profiles.date_of_birth is 'Private. Never exposed to other users.';

create table public.user_roles (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       text not null check (role in ('customer', 'creator', 'moderator', 'admin')),
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);
create index user_roles_role_idx on public.user_roles (role);

create table public.legal_consents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  document    text not null check (document in ('terms', 'privacy', 'creator_terms', 'age_18')),
  version     text not null,
  accepted_at timestamptz not null default now(),
  ip_hash     text,
  user_agent  text
);
create index legal_consents_user_idx on public.legal_consents (user_id, document);

-- ---------------------------------------------------------------------------
-- Catalog / creators
-- ---------------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name        text not null check (char_length(name) between 1 and 30),
  description text,
  icon        text,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.creator_profiles (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null unique references public.profiles (id) on delete cascade,
  slug                 text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$'),
  display_name         text not null check (char_length(display_name) between 1 and 30),
  catchphrase          text check (catchphrase is null or char_length(catchphrase) <= 60),
  introduction         text check (introduction is null or char_length(introduction) <= 3000),
  topics               text check (topics is null or char_length(topics) <= 1000),
  available_hours_note text check (available_hours_note is null or char_length(available_hours_note) <= 300),
  notes                text check (notes is null or char_length(notes) <= 1000),
  price_per_minute     integer not null default 300 check (price_per_minute > 0 and price_per_minute % 10 = 0),
  status               text not null default 'draft'
                       check (status in ('draft', 'pending_review', 'approved', 'rejected', 'suspended', 'hidden')),
  review_note          text,
  reviewed_by          uuid references public.profiles (id) on delete set null,
  reviewed_at          timestamptz,
  approved_at          timestamptz,
  accepts_reservations boolean not null default true,
  uses_ai_content      boolean not null default false,
  ai_disclosure        text,
  -- Denormalised statistics. Only ever written by server-side code from real records.
  rating_avg           numeric(3, 2) not null default 0,
  rating_count         integer not null default 0,
  call_count           integer not null default 0,
  total_call_seconds   bigint not null default 0,
  favorite_count       integer not null default 0,
  last_active_at       timestamptz,
  is_demo              boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint creator_ai_disclosure check (not uses_ai_content or (ai_disclosure is not null and char_length(ai_disclosure) > 0))
);
create index creator_profiles_status_idx on public.creator_profiles (status);
create index creator_profiles_created_idx on public.creator_profiles (created_at desc);

create table public.creator_images (
  id              uuid primary key default gen_random_uuid(),
  creator_id      uuid not null references public.creator_profiles (id) on delete cascade,
  storage_path    text not null,
  url             text not null,
  width           integer,
  height          integer,
  sort_order      integer not null default 0,
  is_ai_generated boolean not null default false,
  created_at      timestamptz not null default now()
);
create index creator_images_creator_idx on public.creator_images (creator_id, sort_order);

create table public.creator_categories (
  creator_id  uuid not null references public.creator_profiles (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  primary key (creator_id, category_id)
);
create index creator_categories_category_idx on public.creator_categories (category_id);

create table public.creator_status (
  creator_id        uuid primary key references public.creator_profiles (id) on delete cascade,
  status            text not null default 'offline' check (status in ('online', 'offline', 'busy', 'away')),
  last_heartbeat_at timestamptz,
  updated_at        timestamptz not null default now()
);
create index creator_status_status_idx on public.creator_status (status);

create table public.creator_schedules (
  id           uuid primary key default gen_random_uuid(),
  creator_id   uuid not null references public.creator_profiles (id) on delete cascade,
  kind         text not null check (kind in ('weekly', 'date')),
  day_of_week  smallint check (day_of_week between 0 and 6),
  date         date,
  start_minute smallint not null check (start_minute between 0 and 1439),
  end_minute   smallint not null check (end_minute between 1 and 1440),
  is_available boolean not null default true,
  created_at   timestamptz not null default now(),
  constraint creator_schedules_kind check (
    (kind = 'weekly' and day_of_week is not null and date is null)
    or (kind = 'date' and date is not null and day_of_week is null)
  ),
  constraint creator_schedules_range check (end_minute > start_minute)
);
create index creator_schedules_creator_idx on public.creator_schedules (creator_id, kind);

create table public.creator_invitations (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  token_hash  text not null unique,
  invited_by  uuid references public.profiles (id) on delete set null,
  accepted_by uuid references public.profiles (id) on delete set null,
  expires_at  timestamptz not null,
  accepted_at timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);

create table public.favorites (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  creator_id uuid not null references public.creator_profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, creator_id)
);
create index favorites_creator_idx on public.favorites (creator_id);

-- ---------------------------------------------------------------------------
-- Reservations
-- ---------------------------------------------------------------------------
create table public.reservations (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null references public.profiles (id) on delete restrict,
  creator_id        uuid not null references public.creator_profiles (id) on delete restrict,
  creator_user_id   uuid not null references public.profiles (id) on delete restrict,
  start_at          timestamptz not null,
  end_at            timestamptz not null,
  duration_minutes  integer not null check (duration_minutes between 5 and 180),
  price_per_minute  integer not null check (price_per_minute > 0),
  fee_rate_bps      integer not null check (fee_rate_bps between 0 and 10000),
  status            text not null default 'pending' check (status in (
                      'pending', 'confirmed', 'rejected', 'cancelled_by_customer', 'cancelled_by_creator',
                      'cancelled_by_admin', 'expired', 'in_progress', 'completed', 'no_show_customer', 'no_show_creator')),
  message           text check (message is null or char_length(message) <= 500),
  cancel_reason     text,
  cancelled_by      uuid references public.profiles (id) on delete set null,
  cancelled_at      timestamptz,
  is_late_cancel    boolean not null default false,
  reminder_sent_at  timestamptz,
  call_session_id   uuid,
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint reservations_range check (end_at > start_at),
  constraint reservations_duration check (end_at - start_at = make_interval(mins => duration_minutes)),
  -- Double-booking prevention at the database level.
  constraint reservations_no_overlap exclude using gist (
    creator_id with =,
    tstzrange(start_at, end_at, '[)') with &&
  ) where (status in ('pending', 'confirmed', 'in_progress'))
);
create index reservations_customer_idx on public.reservations (customer_id, start_at desc);
create index reservations_creator_idx on public.reservations (creator_id, start_at);
create index reservations_status_idx on public.reservations (status, start_at);

-- ---------------------------------------------------------------------------
-- Calls
-- ---------------------------------------------------------------------------
create table public.call_requests (
  id                    uuid primary key default gen_random_uuid(),
  customer_id           uuid not null references public.profiles (id) on delete restrict,
  creator_id            uuid not null references public.creator_profiles (id) on delete restrict,
  reservation_id        uuid references public.reservations (id) on delete set null,
  kind                  text not null check (kind in ('instant', 'reservation')),
  requested_max_minutes integer not null check (requested_max_minutes between 1 and 180),
  utm_source            text,
  utm_medium            text,
  utm_campaign          text,
  referrer_host         text,
  created_at            timestamptz not null default now()
);
create index call_requests_creator_idx on public.call_requests (creator_id, created_at desc);

create table public.call_sessions (
  id                    uuid primary key default gen_random_uuid(),
  request_id            uuid not null unique references public.call_requests (id) on delete restrict,
  customer_id           uuid not null references public.profiles (id) on delete restrict,
  creator_id            uuid not null references public.creator_profiles (id) on delete restrict,
  creator_user_id       uuid not null references public.profiles (id) on delete restrict,
  reservation_id        uuid references public.reservations (id) on delete set null,
  status                text not null default 'requested' check (status in (
                          'requested', 'ringing', 'accepted', 'connecting', 'active', 'reconnecting',
                          'ending', 'completed', 'rejected', 'missed', 'cancelled', 'failed')),
  -- Snapshots taken when the call was requested. Later price / fee changes never affect this row.
  price_per_minute      integer not null check (price_per_minute > 0),
  max_minutes           integer not null check (max_minutes between 1 and 180),
  authorized_amount     integer not null check (authorized_amount > 0),
  fee_rate_bps          integer not null check (fee_rate_bps between 0 and 10000),
  fee_rounding          text not null check (fee_rounding in ('floor', 'round', 'ceil')),
  payment_fee_bearer    text not null check (payment_fee_bearer in ('platform', 'creator')),
  payment_fee_rate_bps  integer not null check (payment_fee_rate_bps between 0 and 2000),
  hold_days             integer not null check (hold_days between 0 and 90),
  room_name             text unique,
  payment_deadline_at   timestamptz,
  ring_expires_at       timestamptz,
  accepted_at           timestamptz,
  connect_deadline_at   timestamptz,
  started_at            timestamptz,
  ended_at              timestamptz,
  reconnect_deadline_at timestamptz,
  warning_sent_at       timestamptz,
  end_reason            text check (end_reason is null or end_reason in (
                          'customer_ended', 'creator_ended', 'limit_reached', 'disconnected', 'admin_terminated',
                          'blocked', 'emergency', 'rejected', 'missed', 'cancelled', 'payment_failed',
                          'connect_timeout', 'creator_unavailable', 'system')),
  ended_by              uuid references public.profiles (id) on delete set null,
  billable_seconds      integer check (billable_seconds is null or billable_seconds >= 0),
  billed_minutes        integer check (billed_minutes is null or billed_minutes >= 0),
  final_amount          integer check (final_amount is null or final_amount >= 0),
  platform_fee          integer,
  creator_earning       integer,
  is_demo               boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint call_sessions_auth_amount check (authorized_amount = price_per_minute * max_minutes),
  constraint call_sessions_cap check (final_amount is null or final_amount <= authorized_amount),
  constraint call_sessions_minutes_cap check (billed_minutes is null or billed_minutes <= max_minutes),
  constraint call_sessions_not_self check (customer_id <> creator_user_id)
);
-- Exclusive control: a creator (and a customer) can only have one live call at a time.
create unique index call_sessions_one_live_per_creator on public.call_sessions (creator_id)
  where status in ('requested', 'ringing', 'accepted', 'connecting', 'active', 'reconnecting', 'ending');
create unique index call_sessions_one_live_per_customer on public.call_sessions (customer_id)
  where status in ('requested', 'ringing', 'accepted', 'connecting', 'active', 'reconnecting', 'ending');
create index call_sessions_customer_idx on public.call_sessions (customer_id, created_at desc);
create index call_sessions_creator_idx on public.call_sessions (creator_id, created_at desc);
create index call_sessions_status_idx on public.call_sessions (status, updated_at);

alter table public.reservations
  add constraint reservations_call_session_fk foreign key (call_session_id)
  references public.call_sessions (id) on delete set null;

create table public.call_events (
  id                   uuid primary key default gen_random_uuid(),
  session_id           uuid not null references public.call_sessions (id) on delete cascade,
  event_type           text not null,
  participant_role     text check (participant_role is null or participant_role in ('customer', 'creator')),
  participant_identity text,
  occurred_at          timestamptz not null,
  source               text not null check (source in ('livekit_webhook', 'server', 'poll', 'demo')),
  external_id          text,
  payload              jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now()
);
create unique index call_events_dedupe on public.call_events (session_id, external_id) where external_id is not null;
create index call_events_session_idx on public.call_events (session_id, occurred_at);

create table public.call_connection_intervals (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.call_sessions (id) on delete cascade,
  started_at timestamptz not null,
  ended_at   timestamptz,
  created_at timestamptz not null default now(),
  constraint call_intervals_range check (ended_at is null or ended_at >= started_at)
);
create index call_intervals_session_idx on public.call_connection_intervals (session_id, started_at);

-- ---------------------------------------------------------------------------
-- Payments / payouts
-- ---------------------------------------------------------------------------
create table public.payments (
  id                     uuid primary key default gen_random_uuid(),
  call_session_id        uuid not null unique references public.call_sessions (id) on delete restrict,
  customer_id            uuid not null references public.profiles (id) on delete restrict,
  creator_id             uuid not null references public.creator_profiles (id) on delete restrict,
  provider               text not null check (provider in ('stripe', 'demo')),
  mode                   text not null check (mode in ('demo', 'test', 'live')),
  provider_intent_id     text unique,
  provider_charge_id     text,
  status                 text not null default 'requires_payment_method' check (status in (
                           'requires_payment_method', 'requires_action', 'processing', 'authorized', 'captured',
                           'partially_refunded', 'refunded', 'canceled', 'failed', 'capture_failed', 'disputed')),
  authorized_amount      integer not null check (authorized_amount > 0),
  captured_amount        integer not null default 0 check (captured_amount >= 0),
  refunded_amount        integer not null default 0 check (refunded_amount >= 0),
  application_fee_amount integer check (application_fee_amount is null or application_fee_amount >= 0),
  currency               text not null default 'jpy' check (currency = 'jpy'),
  failure_code           text,
  failure_message        text,
  receipt_number         text unique,
  authorized_at          timestamptz,
  captured_at            timestamptz,
  canceled_at            timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint payments_capture_cap check (captured_amount <= authorized_amount),
  constraint payments_refund_cap check (refunded_amount <= captured_amount)
);
create index payments_customer_idx on public.payments (customer_id, created_at desc);
create index payments_status_idx on public.payments (status, updated_at);

create table public.payment_events (
  id                uuid primary key default gen_random_uuid(),
  payment_id        uuid not null references public.payments (id) on delete cascade,
  event_type        text not null,
  provider_event_id text,
  amount            integer,
  payload           jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now()
);
create unique index payment_events_dedupe on public.payment_events (payment_id, provider_event_id) where provider_event_id is not null;
create index payment_events_payment_idx on public.payment_events (payment_id, created_at);

create table public.connected_accounts (
  id                  uuid primary key default gen_random_uuid(),
  creator_id          uuid not null unique references public.creator_profiles (id) on delete restrict,
  provider            text not null check (provider in ('stripe', 'demo')),
  mode                text not null check (mode in ('demo', 'test', 'live')),
  provider_account_id text not null unique,
  charges_enabled     boolean not null default false,
  payouts_enabled     boolean not null default false,
  details_submitted   boolean not null default false,
  requirements_due    jsonb not null default '[]'::jsonb,
  disabled_reason     text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table public.payouts (
  id                   uuid primary key default gen_random_uuid(),
  creator_id           uuid not null references public.creator_profiles (id) on delete restrict,
  connected_account_id uuid references public.connected_accounts (id) on delete restrict,
  provider_payout_id   text unique,
  amount               integer not null check (amount > 0),
  status               text not null default 'processing' check (status in ('processing', 'paid', 'failed', 'canceled')),
  mode                 text not null check (mode in ('demo', 'test', 'live')),
  arrival_date         date,
  failure_message      text,
  idempotency_key      text not null unique,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index payouts_creator_idx on public.payouts (creator_id, created_at desc);

create table public.earnings (
  id              uuid primary key default gen_random_uuid(),
  creator_id      uuid not null references public.creator_profiles (id) on delete restrict,
  call_session_id uuid not null unique references public.call_sessions (id) on delete restrict,
  payment_id      uuid not null unique references public.payments (id) on delete restrict,
  gross_amount    integer not null check (gross_amount >= 0),
  platform_fee    integer not null check (platform_fee >= 0),
  payment_fee     integer not null default 0 check (payment_fee >= 0),
  net_amount      integer not null check (net_amount >= 0),
  reversed_amount integer not null default 0 check (reversed_amount >= 0),
  status          text not null default 'pending' check (status in ('pending', 'held', 'available', 'processing', 'paid', 'failed', 'reversed')),
  hold_until      timestamptz,
  available_at    timestamptz,
  paid_at         timestamptz,
  payout_id       uuid references public.payouts (id) on delete set null,
  mode            text not null check (mode in ('demo', 'test', 'live')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint earnings_split check (net_amount = gross_amount - platform_fee - payment_fee),
  constraint earnings_reversal_cap check (reversed_amount <= net_amount)
);
create index earnings_creator_idx on public.earnings (creator_id, status, created_at desc);
create index earnings_hold_idx on public.earnings (status, hold_until);

create table public.transfers (
  id                   uuid primary key default gen_random_uuid(),
  earning_id           uuid references public.earnings (id) on delete restrict,
  payment_id           uuid not null references public.payments (id) on delete restrict,
  creator_id           uuid not null references public.creator_profiles (id) on delete restrict,
  provider_transfer_id text unique,
  amount               integer not null check (amount >= 0),
  reversed_amount      integer not null default 0 check (reversed_amount >= 0),
  status               text not null default 'created' check (status in ('created', 'partially_reversed', 'reversed')),
  mode                 text not null check (mode in ('demo', 'test', 'live')),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table public.refunds (
  id                      uuid primary key default gen_random_uuid(),
  payment_id              uuid not null references public.payments (id) on delete restrict,
  provider_refund_id      text unique,
  amount                  integer not null check (amount > 0),
  creator_reversal_amount integer not null default 0 check (creator_reversal_amount >= 0),
  platform_fee_refund     integer not null default 0 check (platform_fee_refund >= 0),
  reason                  text not null,
  status                  text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'canceled')),
  requested_by            uuid references public.profiles (id) on delete set null,
  idempotency_key         text not null unique,
  failure_message         text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index refunds_payment_idx on public.refunds (payment_id);

create table public.disputes (
  id                      uuid primary key default gen_random_uuid(),
  payment_id              uuid not null references public.payments (id) on delete restrict,
  provider_dispute_id     text not null unique,
  amount                  integer not null check (amount >= 0),
  reason                  text,
  status                  text not null,
  creator_reversal_amount integer not null default 0,
  evidence_due_by         timestamptz,
  closed_at               timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

-- Append-only, traceable ledger of creator earnings. Balances are always derived from this table.
create table public.ledger_entries (
  id              bigint generated always as identity primary key,
  creator_id      uuid not null references public.creator_profiles (id) on delete restrict,
  group_id        uuid not null,
  bucket          text not null check (bucket in ('pending', 'held', 'available', 'processing', 'paid', 'reversed')),
  amount          integer not null check (amount <> 0),
  entry_type      text not null check (entry_type in (
                    'earning_accrued', 'payment_confirmed', 'hold_released', 'payout_started', 'payout_paid',
                    'payout_failed', 'refund_reversal', 'dispute_reversal', 'dispute_reinstated', 'adjustment')),
  earning_id      uuid references public.earnings (id) on delete restrict,
  payout_id       uuid references public.payouts (id) on delete restrict,
  refund_id       uuid references public.refunds (id) on delete restrict,
  dispute_id      uuid references public.disputes (id) on delete restrict,
  mode            text not null check (mode in ('demo', 'test', 'live')),
  idempotency_key text not null unique,
  memo            text,
  created_at      timestamptz not null default now()
);
create index ledger_entries_creator_idx on public.ledger_entries (creator_id, bucket);
create index ledger_entries_group_idx on public.ledger_entries (group_id);

-- ---------------------------------------------------------------------------
-- Trust & safety
-- ---------------------------------------------------------------------------
create table public.verifications (
  id                    uuid primary key default gen_random_uuid(),
  creator_id            uuid not null unique references public.creator_profiles (id) on delete cascade,
  user_id               uuid not null references public.profiles (id) on delete cascade,
  status                text not null default 'unverified'
                        check (status in ('unverified', 'pending', 'verified', 'rejected', 'requires_action')),
  identity_status       text not null default 'unverified'
                        check (identity_status in ('unverified', 'pending', 'verified', 'rejected', 'requires_action')),
  age_verified          boolean not null default false,
  profile_review_status text not null default 'pending' check (profile_review_status in ('pending', 'approved', 'rejected')),
  provider              text not null default 'stripe_connect' check (provider in ('stripe_connect', 'demo')),
  rejection_reason      text,
  verified_at           timestamptz,
  reviewed_by           uuid references public.profiles (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table public.reviews (
  id              uuid primary key default gen_random_uuid(),
  call_session_id uuid not null unique references public.call_sessions (id) on delete restrict,
  customer_id     uuid not null references public.profiles (id) on delete restrict,
  creator_id      uuid not null references public.creator_profiles (id) on delete restrict,
  rating          smallint not null check (rating between 1 and 5),
  body            text check (body is null or char_length(body) <= 1000),
  status          text not null default 'published' check (status in ('published', 'hidden')),
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index reviews_creator_idx on public.reviews (creator_id, created_at desc) where status = 'published';

create table public.reports (
  id               uuid primary key default gen_random_uuid(),
  reporter_id      uuid not null references public.profiles (id) on delete restrict,
  target_user_id   uuid not null references public.profiles (id) on delete restrict,
  call_session_id  uuid references public.call_sessions (id) on delete set null,
  review_id        uuid references public.reviews (id) on delete set null,
  category         text not null check (category in (
                     'spam', 'harassment', 'inappropriate_speech', 'solicitation', 'impersonation',
                     'fraud', 'sexual_request', 'minor', 'other')),
  detail           text check (detail is null or char_length(detail) <= 2000),
  status           text not null default 'open' check (status in ('open', 'in_review', 'resolved', 'dismissed')),
  assigned_to      uuid references public.profiles (id) on delete set null,
  resolution       text,
  resolved_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint reports_not_self check (reporter_id <> target_user_id)
);
create index reports_status_idx on public.reports (status, created_at desc);
create index reports_target_idx on public.reports (target_user_id);

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

create table public.moderation_actions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  action     text not null check (action in ('warning', 'suspend', 'ban', 'hide_profile', 'unhide_profile', 'restore')),
  reason     text not null,
  report_id  uuid references public.reports (id) on delete set null,
  expires_at timestamptz,
  actor_id   uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index moderation_actions_user_idx on public.moderation_actions (user_id, created_at desc);

create table public.appeals (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles (id) on delete cascade,
  moderation_action_id uuid references public.moderation_actions (id) on delete set null,
  body                 text not null check (char_length(body) between 1 and 2000),
  status               text not null default 'open' check (status in ('open', 'accepted', 'rejected')),
  response             text,
  handled_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Notifications / support / content
-- ---------------------------------------------------------------------------
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       text not null,
  title      text not null,
  body       text,
  link       text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table public.support_tickets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete set null,
  email      text not null,
  name       text,
  category   text not null check (category in ('account', 'payment', 'call', 'creator', 'report', 'other')),
  subject    text not null check (char_length(subject) between 1 and 100),
  body       text not null check (char_length(body) between 1 and 4000),
  status     text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_status_idx on public.support_tickets (status, created_at desc);

create table public.announcements (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 100),
  body         text not null,
  audience     text not null default 'all' check (audience in ('all', 'customers', 'creators')),
  published_at timestamptz,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Platform operations
-- ---------------------------------------------------------------------------
create table public.platform_settings (
  id         smallint primary key default 1 check (id = 1),
  settings   jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id) on delete set null,
  action      text not null,
  target_type text,
  target_id   text,
  details     jsonb not null default '{}'::jsonb,
  ip_hash     text,
  created_at  timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

create table public.webhook_events (
  id           uuid primary key default gen_random_uuid(),
  provider     text not null check (provider in ('stripe', 'stripe_connect', 'livekit')),
  event_id     text not null,
  event_type   text not null,
  status       text not null default 'received' check (status in ('received', 'processed', 'failed', 'ignored')),
  attempts     integer not null default 0,
  last_error   text,
  payload      jsonb not null default '{}'::jsonb,
  received_at  timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, event_id)
);
create index webhook_events_status_idx on public.webhook_events (status, received_at);

create table public.scheduled_jobs (
  id          uuid primary key default gen_random_uuid(),
  job_name    text not null,
  status      text not null default 'running' check (status in ('running', 'succeeded', 'failed', 'skipped')),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  result      jsonb not null default '{}'::jsonb,
  error       text
);
create index scheduled_jobs_name_idx on public.scheduled_jobs (job_name, started_at desc);

create table public.analytics_events (
  id            bigint generated always as identity primary key,
  event_type    text not null check (event_type in (
                  'profile_view', 'checkout_start', 'payment_authorized', 'call_connected', 'call_completed',
                  'booking_created', 'share_click', 'signup')),
  creator_id    uuid references public.creator_profiles (id) on delete set null,
  user_id       uuid references public.profiles (id) on delete set null,
  visitor_id    text,
  utm_source    text,
  utm_medium    text,
  utm_campaign  text,
  referrer_host text,
  path          text,
  created_at    timestamptz not null default now()
);
create index analytics_events_creator_idx on public.analytics_events (creator_id, event_type, created_at);
create index analytics_events_type_idx on public.analytics_events (event_type, created_at);

create table public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  count        integer not null default 1,
  primary key (key, window_start)
);
