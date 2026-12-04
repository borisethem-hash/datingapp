-- Simulated payment intents for PAYMENTS_MODE=mock (development before Stripe is connected).
-- The same table the demo database has (src/server/db/sql/demo-extras.sql). Only the server reads or
-- writes it through its own database connection; browsers (anon / authenticated) get no access at all.
create table if not exists public.demo_intents (
  id              text primary key,
  idempotency_key text not null unique,
  data            jsonb not null,
  updated_at      timestamptz not null default now()
);

alter table public.demo_intents enable row level security;
revoke all on public.demo_intents from anon, authenticated;
