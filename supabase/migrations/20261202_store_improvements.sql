-- TITANS STUDIO: páginas individuais, checkout e cupons.
-- Execute uma vez no Supabase SQL Editor antes de publicar a nova versão.
begin;
alter table public.products add column if not exists full_description text not null default '';
alter table public.products add column if not exists features text[] not null default '{}';
alter table public.products add column if not exists requirements text[] not null default '{}';
alter table public.products add column if not exists installation_notes text not null default '';
alter table public.products add column if not exists license_terms text not null default '';
alter table public.products add column if not exists support_policy text not null default '';
alter table public.products add column if not exists gallery_urls text[] not null default '{}';
alter table public.orders add column if not exists coupon_code text;
alter table public.orders add column if not exists discount_brl numeric(10,2) not null default 0 check (discount_brl >= 0);
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,30}$'),
  discount_percent numeric(5,2) not null check (discount_percent > 0 and discount_percent <= 90),
  active boolean not null default true,
  starts_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
alter table public.coupons enable row level security;
grant select,insert,update,delete on public.coupons to authenticated;
drop policy if exists "Store admins manage coupons" on public.coupons;
create policy "Store admins manage coupons" on public.coupons for all to authenticated
  using (public.can_manage_products()) with check (public.can_manage_products());
commit;
