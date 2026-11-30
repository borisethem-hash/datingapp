-- Security fix: public_profile_cards must be strictly read-only for API roles.
--
-- It is a simple single-table view, so Postgres treats it as auto-updatable, and it runs with the
-- owner's privileges (security_invoker = false), which bypass RLS on public.profiles. Supabase's
-- default privileges had granted INSERT/UPDATE/DELETE on it to anon/authenticated, which would let
-- anyone holding the public key delete or rewrite profiles through the Data API.
revoke insert, update, delete, truncate on public.public_profile_cards from anon, authenticated, public;
grant select on public.public_profile_cards to anon, authenticated;
