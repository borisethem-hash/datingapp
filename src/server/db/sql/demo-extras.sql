-- Demo-only tables (applied after migrations, PGlite only).

-- Uploaded images in demo mode are kept in the embedded DB (no Supabase Storage).
create table if not exists public.demo_media (
  id           uuid primary key default gen_random_uuid(),
  content_type text not null,
  data         bytea not null,
  created_at   timestamptz not null default now()
);

-- Outbound e-mails in demo mode are captured here instead of being sent.
create table if not exists public.demo_outbox (
  id         uuid primary key default gen_random_uuid(),
  to_email   text not null,
  subject    text not null,
  body       text not null,
  created_at timestamptz not null default now()
);

-- Simulated payment intents for the demo payment provider (疑似決済).
create table if not exists public.demo_intents (
  id              text primary key,
  idempotency_key text not null unique,
  data            jsonb not null,
  updated_at      timestamptz not null default now()
);

create table if not exists public.demo_meta (
  key   text primary key,
  value text not null
);

-- Demo sessions (cookie holds an opaque random token, the hash is stored here).
create table if not exists public.demo_sessions (
  token_hash text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Demo password reset tokens.
create table if not exists public.demo_password_resets (
  token_hash text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  used_at    timestamptz
);

alter table public.demo_intents enable row level security;
alter table public.demo_media enable row level security;
alter table public.demo_outbox enable row level security;
alter table public.demo_meta enable row level security;
alter table public.demo_sessions enable row level security;
alter table public.demo_password_resets enable row level security;

-- Identity documents in demo mode (kept apart from demo_media, which is served publicly).
create table if not exists public.demo_private_media (
  id           uuid primary key default gen_random_uuid(),
  content_type text not null,
  data         bytea not null,
  created_at   timestamptz not null default now()
);
alter table public.demo_private_media enable row level security;
revoke all on public.demo_private_media from anon, authenticated;
