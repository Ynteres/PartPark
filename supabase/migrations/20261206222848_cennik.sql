-- PartPark: cennik poglądowy producenta (SPEC: N4, ekran S4 „Cennik”).
--
-- Co dochodzi:
--   1. `price_lists`: kolejne wersje cennika producenta.
--   2. `price_changes`: co zmieniła dana wersja (indeks, cena przed i po). To jest historia cen i źródło trendu.
--   3. `publish_prices`: jedyna droga masowej zmiany cen. Zmienia ceny części zamiennych i indeksów
--      serwisowych producenta, zapisuje historię i nadaje numer wersji.
--
-- Cennik widzi i publikuje wyłącznie konto z rolą „producent”, dla swojego producenta.
-- Klient widzi same ceny (w tabelach `parts` i `service_items`), bez historii i trendu.
-- Bez zmian: RLS na każdej tabeli, nic dla `anon`, każda operacja wymaga drugiego składnika (`aal2`).

create table public.price_lists (
  id uuid primary key default gen_random_uuid(),
  producer_id uuid not null references public.producers (id) on delete cascade,
  version integer not null check (version > 0),
  published_on date not null default current_date,
  published_by uuid,
  created_at timestamptz not null default now(),
  unique (producer_id, version)
);

create table public.price_changes (
  id uuid primary key default gen_random_uuid(),
  price_list_id uuid not null references public.price_lists (id) on delete cascade,
  code text not null,
  name text not null,
  -- Pusta wartość: indeks nie miał wcześniej ceny.
  old_price numeric(10, 2),
  new_price numeric(10, 2) not null check (new_price >= 0),
  unique (price_list_id, code)
);

revoke all on table public.price_lists, public.price_changes from public, anon, authenticated;
grant select on table public.price_lists, public.price_changes to authenticated;

alter table public.price_lists enable row level security;
alter table public.price_changes enable row level security;

create policy "Wymagany drugi składnik" on public.price_lists
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

create policy "Wymagany drugi składnik" on public.price_changes
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

create policy "Producent widzi swoje cenniki" on public.price_lists
  for select to authenticated
  using (producer_id = (select private.user_producer_id()));

-- Podzapytanie przechodzi przez regułę tabeli `price_lists`.
create policy "Producent widzi historię swoich cen" on public.price_changes
  for select to authenticated
  using (exists (select 1 from public.price_lists l where l.id = price_changes.price_list_id));

-- Publikacja cennika. SECURITY DEFINER, bo aplikacja nie ma prawa zapisu do cen.
-- Funkcja sama sprawdza drugi składnik i bierze producenta z konta, które ją wywołuje.
-- Wejście: [{"code": "HT-50-02", "price_net": 724.5}, …]. Wiersze bez zmiany ceny są pomijane.
create function private.publish_prices(p_prices jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_producer uuid;
  v_version integer;
  v_list uuid;
  v_item record;
  v_old numeric;
  v_name text;
  v_new numeric;
  v_changed integer := 0;
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Publikacja wymaga logowania z drugim składnikiem.' using errcode = 'insufficient_privilege';
  end if;

  v_producer := (select private.user_producer_id());
  if v_producer is null then
    raise exception 'To konto nie może opublikować cennika.' using errcode = 'insufficient_privilege';
  end if;

  if jsonb_typeof(p_prices) is distinct from 'array' then
    raise exception 'Nie ma zmian cen do opublikowania.' using errcode = 'no_data_found';
  end if;

  -- Jedna publikacja cennika producenta naraz, żeby numery wersji szły po kolei.
  perform pg_advisory_xact_lock(hashtext('partpark.cennik.' || v_producer::text));

  select coalesce(max(l.version), 0) + 1 into v_version from public.price_lists l where l.producer_id = v_producer;
  insert into public.price_lists (producer_id, version, published_by)
  values (v_producer, v_version, (select auth.uid()))
  returning id into v_list;

  for v_item in
    select btrim(e.value ->> 'code') as code, (e.value ->> 'price_net')::numeric as price
    from jsonb_array_elements(p_prices) e
  loop
    if coalesce(v_item.code, '') = '' or v_item.price is null or v_item.price < 0 then
      raise exception 'Cennik ma wiersz bez indeksu albo z błędną ceną.' using errcode = 'check_violation';
    end if;
    v_new := round(v_item.price, 2);

    select s.price_net, s.name into v_old, v_name
    from public.service_items s where s.producer_id = v_producer and s.code = v_item.code;
    if not found then
      select p.price_net, p.name into v_old, v_name
      from public.parts p join public.products pr on pr.id = p.product_id
      where pr.producer_id = v_producer and p.index_code = v_item.code and p.is_spare
      order by p.created_at, p.id limit 1;
      if not found then
        raise exception 'Nieznany indeks: %', v_item.code using errcode = 'check_violation';
      end if;
    end if;

    if v_old is distinct from v_new then
      insert into public.price_changes (price_list_id, code, name, old_price, new_price)
      values (v_list, v_item.code, v_name, v_old, v_new);
      update public.service_items s set price_net = v_new where s.producer_id = v_producer and s.code = v_item.code;
      update public.parts p set price_net = v_new
      from public.products pr
      where pr.id = p.product_id and pr.producer_id = v_producer and p.index_code = v_item.code and p.is_spare;
      v_changed := v_changed + 1;
    end if;
  end loop;

  if v_changed = 0 then
    raise exception 'Nie ma zmian cen do opublikowania.' using errcode = 'no_data_found';
  end if;
  return v_version;
end;
$$;

revoke all on function private.publish_prices(jsonb) from public, anon;
grant execute on function private.publish_prices(jsonb) to authenticated;

-- Wejście dla Data API. Działa z uprawnieniami wywołującego; całą pracę wykonuje funkcja wyżej.
create function public.publish_prices(p_prices jsonb)
returns integer
language sql
security invoker
set search_path = ''
as $$
  select private.publish_prices(p_prices);
$$;

revoke all on function public.publish_prices(jsonb) from public, anon;
grant execute on function public.publish_prices(jsonb) to authenticated;
