-- Print files stay private.
--
-- products.image_url used to be the full master (the file posters and
-- stickers are printed from), readable by anyone through the catalog API and
-- served from a guessable address. From here on:
--   * product_files.master_url holds the master, at a random address
--     (m/<random>.png on R2) that only admins can read;
--   * products.image_url is the public display picture (same as display_url);
--   * products.zoom_url is a watermarked picture for the zoom views.
-- scripts/build-thumbs.mjs moves existing masters over; the admin does it on save.

alter table public.products add column if not exists zoom_url text;

create table if not exists public.product_files (
  product_id uuid primary key references public.products(id) on delete cascade,
  master_url text not null,
  -- the public address the master had before it was moved (deleted later by
  -- scripts/delete-public-masters.mjs once nothing points at it)
  source_url text,
  created_at timestamptz not null default now()
);

alter table public.product_files enable row level security;

drop policy if exists "admins read product files" on public.product_files;
create policy "admins read product files" on public.product_files
  for select using (public.is_admin());

drop policy if exists "admins write product files" on public.product_files;
create policy "admins write product files" on public.product_files
  for all using (public.is_admin()) with check (public.is_admin());

-- Shoppers and visitors never see this table, even through a bug in a policy.
revoke all on public.product_files from anon;

notify pgrst, 'reload schema';
