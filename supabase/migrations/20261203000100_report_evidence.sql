-- Screenshots attached to a report by the reporter (up to 3).
-- Stored in the private image bucket (only the server can read them) and streamed to staff through
-- an audited route. They are deleted 90 days after the report was closed (reconcile job).
alter table public.reports add column attachment_paths text[] not null default '{}'
  constraint reports_attachment_limit check (cardinality(attachment_paths) <= 3);
alter table public.reports add column attachments_purged_at timestamptz;
