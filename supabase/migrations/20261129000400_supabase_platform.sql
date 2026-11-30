-- @supabase-only
-- Statements that depend on Supabase-managed schemas (storage, realtime publication).
-- This file is skipped by the local demo database (PGlite).

-- Realtime: presence list, call status and notifications push to subscribed browsers (RLS applies).
alter publication supabase_realtime add table public.creator_status;
alter publication supabase_realtime add table public.call_sessions;
alter publication supabase_realtime add table public.notifications;

-- Storage buckets. Objects are written only by the server (service role) after validation,
-- re-encoding and metadata stripping. Public read is required for profile images.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('creator-images', 'creator-images', true, 5242880, array['image/webp']),
  ('avatars', 'avatars', true, 2097152, array['image/webp'])
on conflict (id) do nothing;
