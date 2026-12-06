-- PartPark MVP: dane dla ścieżki klienta „Produkt → Części” (SPEC: M2, M3, M4).
--
-- Co dochodzi:
--   1. Na produkcie: opublikowana wersja sBoM i data publikacji.
--   2. `parts`: elementy modelu produktu. Część zamienna ma indeks i cenę poglądową;
--      pozostałe elementy mają tylko kształt, żeby model był kompletny.
--   3. `service_items`: indeksy serwisowe producenta z ceną poglądową (śruby, uszczelki, smary).
--   4. `part_kit_items`: komplet części, czyli indeks serwisowy albo inny element tego samego modelu.
--
-- Zasady są te same co w pierwszej migracji: RLS na każdej tabeli, sam odczyt dla zalogowanych,
-- nic dla `anon`, a każdy odczyt wymaga drugiego składnika (`aal2`).
-- Klient dostaje wyłącznie dane produktów, które wskazał mu administrator PartPark
-- i które mają opublikowaną wersję sBoM.

alter table public.products
  add column sbom_version integer,
  add column sbom_published_on date,
  add constraint products_sbom_wersja_z_data
    check ((sbom_version is null) = (sbom_published_on is null)),
  add constraint products_sbom_wersja_dodatnia
    check (sbom_version is null or sbom_version > 0);

create table public.service_items (
  id uuid primary key default gen_random_uuid(),
  producer_id uuid not null references public.producers (id) on delete restrict,
  code text not null,
  name text not null,
  price_net numeric(10, 2) not null check (price_net >= 0),
  created_at timestamptz not null default now(),
  unique (producer_id, code)
);

create table public.parts (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  key text not null,
  group_name text not null,
  name text not null,
  is_spare boolean not null default false,
  index_code text,
  price_net numeric(10, 2) check (price_net >= 0),
  -- Przesunięcie elementu w widoku rozsuniętym: [x, y, z].
  explode real[] not null default '{0,0,0}' check (cardinality(explode) = 3),
  -- Kształt elementu: lista brył (prostopadłościan, walec, kula) z wymiarami, kolorem i położeniem.
  geometry jsonb not null default '[]'::jsonb check (jsonb_typeof(geometry) = 'array'),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, key),
  -- Część zamienna bez indeksu albo bez ceny nie może trafić do klienta (SPEC, M10).
  constraint parts_czesc_zamienna_ma_indeks_i_cene
    check (not is_spare or (index_code is not null and price_net is not null))
);

create table public.part_kit_items (
  id uuid primary key default gen_random_uuid(),
  part_id uuid not null references public.parts (id) on delete cascade,
  service_item_id uuid references public.service_items (id) on delete restrict,
  kit_part_id uuid references public.parts (id) on delete cascade,
  quantity numeric(8, 2) not null check (quantity > 0),
  required boolean not null default true,
  sort_order integer not null default 0,
  unique (part_id, sort_order),
  constraint part_kit_items_jedno_zrodlo
    check ((service_item_id is null) <> (kit_part_id is null)),
  constraint part_kit_items_nie_sam_siebie
    check (kit_part_id is null or kit_part_id <> part_id)
);

create index part_kit_items_service_item_id_idx on public.part_kit_items (service_item_id);
create index part_kit_items_kit_part_id_idx on public.part_kit_items (kit_part_id);

-- Komplet może wskazywać tylko element tego samego modelu albo indeks tego samego producenta,
-- a sama część musi być częścią zamienną.
create function private.part_kit_items_spojnosc()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_product uuid;
  v_producer uuid;
  v_spare boolean;
begin
  select p.product_id, pr.producer_id, p.is_spare
    into v_product, v_producer, v_spare
  from public.parts p
  join public.products pr on pr.id = p.product_id
  where p.id = new.part_id;

  if not v_spare then
    raise exception 'Komplet można dodać tylko do części zamiennej.'
      using errcode = 'check_violation';
  end if;

  if new.kit_part_id is not null and not exists (
    select 1 from public.parts k
    where k.id = new.kit_part_id and k.product_id = v_product and k.is_spare
  ) then
    raise exception 'Element kompletu musi być częścią zamienną tego samego produktu.'
      using errcode = 'check_violation';
  end if;

  if new.service_item_id is not null and not exists (
    select 1 from public.service_items s
    where s.id = new.service_item_id and s.producer_id = v_producer
  ) then
    raise exception 'Indeks serwisowy w komplecie musi należeć do producenta tego produktu.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create trigger part_kit_items_spojnosc
before insert or update on public.part_kit_items
for each row execute function private.part_kit_items_spojnosc();

revoke all on function private.part_kit_items_spojnosc() from public, anon, authenticated;

-- Uprawnienia: nic dla `anon`, sam odczyt dla `authenticated`.
revoke all on table public.service_items, public.parts, public.part_kit_items
  from public, anon, authenticated;
grant select on table public.service_items, public.parts, public.part_kit_items
  to authenticated;

alter table public.service_items enable row level security;
alter table public.parts enable row level security;
alter table public.part_kit_items enable row level security;

-- Drugi składnik jest wymagany przy każdej operacji.
create policy "Wymagany drugi składnik" on public.service_items
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

create policy "Wymagany drugi składnik" on public.parts
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

create policy "Wymagany drugi składnik" on public.part_kit_items
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- Klient widzi wskazany produkt dopiero po publikacji sBoM (SPEC, US2 K3).
drop policy "Klient widzi wskazane produkty" on public.products;

create policy "Klient widzi wskazane produkty" on public.products
  for select to authenticated
  using (
    sbom_version is not null
    and exists (
      select 1
      from public.client_product_access a
      where a.product_id = products.id
        and a.client_id = (select auth.uid())
    )
  );

-- Części widzi ten, kto widzi produkt. Podzapytanie przechodzi przez reguły tabeli `products`:
-- klient tylko wskazane i opublikowane, producent tylko swoje, administrator wszystkie.
create policy "Części widzi ten, kto widzi produkt" on public.parts
  for select to authenticated
  using (
    exists (select 1 from public.products pr where pr.id = parts.product_id)
  );

-- Komplet widzi ten, kto widzi jego część. Podzapytanie przechodzi przez reguły tabeli `parts`.
create policy "Komplet widzi ten, kto widzi część" on public.part_kit_items
  for select to authenticated
  using (
    exists (select 1 from public.parts p where p.id = part_kit_items.part_id)
  );

-- Indeksy serwisowe: klient tylko te, które są w kompletach widocznych części;
-- producent wszystkie swoje; administrator wszystkie.
create policy "Indeks z widocznego kompletu" on public.service_items
  for select to authenticated
  using (
    exists (select 1 from public.part_kit_items k where k.service_item_id = service_items.id)
  );

create policy "Producent widzi swoje indeksy" on public.service_items
  for select to authenticated
  using (producer_id = (select private.user_producer_id()));

create policy "Administrator widzi indeksy" on public.service_items
  for select to authenticated
  using ((select private.user_role()) = 'administrator');
