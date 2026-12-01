-- @supabase-only
-- Private bucket for identity documents: not public, no storage policies, so only the server
-- (service role) can read or write. Images are streamed to staff through an audited API route.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('identity-documents', 'identity-documents', false, 8388608, array['image/webp'])
on conflict (id) do update set public = false;
