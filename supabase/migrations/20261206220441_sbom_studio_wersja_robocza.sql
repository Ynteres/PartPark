-- PartPark MVP: sBoM Studio, etap 1 (SPEC: M8 bez importu, M9, M10; US7 K1, US8, US9).
--
-- Co dochodzi:
--   1. `sbom_drafts`: wersja robocza sBoM, jedna na produkt. Trzyma tylko zmiany względem
--      opublikowanej wersji. Klient jej nie widzi, więc praca producenta nie zmienia katalogu.
--   2. `publish_sbom`: jedyna droga, którą zmiany trafiają do tabel czytanych przez klientów.
--      Przenosi wersję roboczą do `parts` i `part_kit_items`, podnosi numer wersji i usuwa wersję roboczą.
--   3. Producent może dopisać indeks serwisowy swojego producenta („Dodaj indeks ręcznie”).
--
-- Dostęp ma wyłącznie konto z rolą „producent” i wyłącznie do produktów swojego producenta.
-- Klient, administrator platformy i konto bez roli nie widzą wersji roboczych i niczego nie opublikują.
-- Bez zmian: RLS na każdej tabeli, nic dla `anon`, każda operacja wymaga drugiego składnika (`aal2`).

create table public.sbom_drafts (
  product_id uuid primary key references public.products (id) on delete cascade,
  -- Klucz: identyfikator elementu. Wartość: pola, które producent zmienił, np.
  -- {"name": "…", "is_spare": true, "index_code": "…", "price_net": 12.5,
  --  "kit": [{"service_item_id": "…", "kit_part_id": null, "quantity": 1, "required": true}]}
  changes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(changes) = 'object' and length(changes::text) < 200000),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create function private.sbom_drafts_slad()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

revoke all on function private.sbom_drafts_slad() from public, anon, authenticated;

create trigger sbom_drafts_slad
before insert or update on public.sbom_drafts
for each row execute function private.sbom_drafts_slad();

revoke all on table public.sbom_drafts from public, anon, authenticated;
grant select, insert, update, delete on table public.sbom_drafts to authenticated;

alter table public.sbom_drafts enable row level security;

create policy "Wymagany drugi składnik" on public.sbom_drafts
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- `private.user_producer_id()` zwraca producenta tylko kontu z rolą „producent”.
create policy "Producent pracuje na wersjach roboczych swoich produktów" on public.sbom_drafts
  for all to authenticated
  using (
    exists (
      select 1 from public.products pr
      where pr.id = sbom_drafts.product_id
        and pr.producer_id = (select private.user_producer_id())
    )
  )
  with check (
    exists (
      select 1 from public.products pr
      where pr.id = sbom_drafts.product_id
        and pr.producer_id = (select private.user_producer_id())
    )
  );

-- Indeks dopisany ręcznie: tylko wstawienie i tylko dla własnego producenta.
-- Zmiana ceny istniejącego indeksu należy do ekranu „Cennik” (następny etap).
grant insert (producer_id, code, name, price_net) on table public.service_items to authenticated;

create policy "Producent dopisuje swoje indeksy" on public.service_items
  for insert to authenticated
  with check (producer_id = (select private.user_producer_id()));

-- Publikacja. SECURITY DEFINER jest potrzebne, bo aplikacja nie ma prawa zapisu do `parts`,
-- `part_kit_items` ani `products`: każda zmiana widoczna dla klientów przechodzi przez tę funkcję.
-- Funkcja sama sprawdza drugi składnik i to, czy produkt należy do producenta wywołującego konta.
create function private.publish_sbom(p_product uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_producer uuid;
  v_version integer;
  v_changes jsonb;
  v_row record;
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Publikacja wymaga logowania z drugim składnikiem.' using errcode = 'insufficient_privilege';
  end if;

  select pr.producer_id, pr.sbom_version into v_producer, v_version
  from public.products pr where pr.id = p_product for update;

  if v_producer is null or v_producer is distinct from (select private.user_producer_id()) then
    raise exception 'To konto nie może opublikować tego produktu.' using errcode = 'insufficient_privilege';
  end if;

  select d.changes into v_changes from public.sbom_drafts d where d.product_id = p_product for update;
  v_changes := coalesce(v_changes, '{}'::jsonb);

  if v_changes = '{}'::jsonb and v_version is not null then
    raise exception 'Nie ma zmian do opublikowania.' using errcode = 'no_data_found';
  end if;

  -- Krok 1: pola elementów. Komplety idą później, bo mogą wskazywać część zatwierdzoną w tej samej publikacji.
  for v_row in select e.key, e.value from jsonb_each(v_changes) e loop
    update public.parts p set
      name = case when v_row.value ? 'name' and btrim(v_row.value ->> 'name') <> '' then btrim(v_row.value ->> 'name') else p.name end,
      is_spare = case when v_row.value ? 'is_spare' then (v_row.value ->> 'is_spare')::boolean else p.is_spare end,
      index_code = case when v_row.value ? 'index_code' then nullif(btrim(v_row.value ->> 'index_code'), '') else p.index_code end,
      price_net = case when v_row.value ? 'price_net' then (v_row.value ->> 'price_net')::numeric else p.price_net end
    where p.id = v_row.key::uuid and p.product_id = p_product;
    if not found then
      raise exception 'Wersja robocza wskazuje element spoza tego produktu.' using errcode = 'check_violation';
    end if;
  end loop;

  -- Krok 2: element wyłączony z części zamiennych traci swój komplet i znika z cudzych kompletów.
  delete from public.part_kit_items k
  using public.parts p
  where p.product_id = p_product and not p.is_spare and (k.part_id = p.id or k.kit_part_id = p.id);

  -- Krok 3: komplety z wersji roboczej zastępują opublikowane.
  for v_row in select e.key, e.value from jsonb_each(v_changes) e where e.value ? 'kit' loop
    delete from public.part_kit_items k where k.part_id = v_row.key::uuid;
    if exists (select 1 from public.parts p where p.id = v_row.key::uuid and p.is_spare) then
      insert into public.part_kit_items (part_id, service_item_id, kit_part_id, quantity, required, sort_order)
      select v_row.key::uuid, (i.value ->> 'service_item_id')::uuid, (i.value ->> 'kit_part_id')::uuid,
             (i.value ->> 'quantity')::numeric, coalesce((i.value ->> 'required')::boolean, true), i.ordinality
      from jsonb_array_elements(v_row.value -> 'kit') with ordinality i;
    end if;
  end loop;

  update public.products
  set sbom_version = coalesce(sbom_version, 0) + 1, sbom_published_on = current_date
  where id = p_product
  returning sbom_version into v_version;

  delete from public.sbom_drafts where product_id = p_product;
  return v_version;
end;
$$;

revoke all on function private.publish_sbom(uuid) from public, anon;
grant execute on function private.publish_sbom(uuid) to authenticated;

-- Wejście dla Data API. Działa z uprawnieniami wywołującego; całą pracę wykonuje funkcja wyżej.
create function public.publish_sbom(p_product uuid)
returns integer
language sql
security invoker
set search_path = ''
as $$
  select private.publish_sbom(p_product);
$$;

revoke all on function public.publish_sbom(uuid) from public, anon;
grant execute on function public.publish_sbom(uuid) to authenticated;
