-- Monthly money report on the admin's Journeys page. Carts are deleted 30 days
-- after their last change (save_cart), so their month totals would vanish. Just
-- before a cart row goes, its date, value and status are kept here: no lines,
-- no token, no user, nothing that says who it was.

create table if not exists public.cart_history (
  id uuid primary key,
  status text not null,
  item_count integer not null default 0,
  value integer not null default 0,
  created_at timestamptz not null,
  ordered_at timestamptz,
  removed_at timestamptz not null default now()
);

create index if not exists cart_history_created on public.cart_history (created_at desc);

alter table public.cart_history enable row level security;
drop policy if exists "admins read cart history" on public.cart_history;
create policy "admins read cart history" on public.cart_history for select using (public.is_admin());

-- A cart emptied by the shopper (value 0 after save) never had a value worth
-- keeping; anything else is kept. It can never block the delete.
create or replace function public.keep_cart_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.value > 0 then
    insert into cart_history (id, status, item_count, value, created_at, ordered_at)
    values (old.id, old.status, old.item_count, old.value, old.created_at, old.ordered_at)
    on conflict (id) do nothing;
  end if;
  return old;
exception when others then
  return old;
end $$;

drop trigger if exists carts_keep_history on public.carts;
create trigger carts_keep_history
  before delete on public.carts
  for each row execute function public.keep_cart_history();
