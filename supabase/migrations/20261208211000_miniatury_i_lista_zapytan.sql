-- PartPark: miniatury produktów w katalogu, lista zapytań klienta i status zapytania od producenta.
-- Decyzje właściciela PartPark z 2026-12-08.
--
-- Co dochodzi:
--   1. `products.thumbnail`: miniatura produktu do katalogu (obraz w adresie data:, do 300 tys. znaków). Tworzy ją
--      przeglądarka z modelu 3D, z napisem „Wygenerowano przy pomocy AI” w prawym dolnym rogu. Zapisuje ją producent
--      swojego produktu funkcją `set_product_thumbnail` (sBoM Studio robi to po publikacji).
--   2. `rfq_sends` trzyma teraz każde utworzone zapytanie, także bez wysyłki e-mailem: treść zapytania (pozycje, dane
--      firmy, suma), stan wysyłki i status od producenta („w przygotowaniu”, „oferta wysłana”). Stan „zarezerwowane”
--      nazywa się teraz „utworzone”.
--   3. `create_rfqs` zastępuje `reserve_rfqs`: zapisuje zapytania z treścią i nadaje numery. Limit 20 zapytań na konto
--      w ciągu doby obejmuje każde utworzone zapytanie.
--   4. Odczyt listy: klient widzi swoje zapytania, producent zapytania do swojego producenta. Zapisu do tabeli
--      aplikacja nadal nie ma; status od producenta zmienia funkcja `set_offer_status`.
--
-- Kolejność wdrożenia: najpierw ta migracja, potem strona. Strona z wcześniejszego wdrożenia woła `reserve_rfqs` tylko
-- przy włączonej wysyłce e-mailem, a ta nie jest jeszcze włączona (brak klucza usługi pocztowej).

-- ---------- 1. Miniatury produktów
alter table public.products
  add column thumbnail text
    constraint products_thumbnail_format check (
      thumbnail is null
      or (char_length(thumbnail) <= 300000 and thumbnail ~ '^data:image/(webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$')
    );

comment on column public.products.thumbnail is
  'Miniatura do katalogu: obraz z modelu 3D z napisem „Wygenerowano przy pomocy AI”. Zapisuje ją producent funkcją set_product_thumbnail.';

create function private.set_product_thumbnail(p_product uuid, p_thumbnail text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Zmiana miniatury wymaga logowania z drugim składnikiem.' using errcode = 'insufficient_privilege';
  end if;
  update public.products p
  set thumbnail = p_thumbnail
  where p.id = p_product and p.producer_id = (select private.user_producer_id());
  if not found then
    raise exception 'To konto nie może zmienić miniatury tego produktu.' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

-- ---------- 2. Zapytania: treść, stan „utworzone”, status od producenta
alter table public.rfq_sends drop constraint rfq_sends_status;
update public.rfq_sends set status = 'utworzone' where status = 'zarezerwowane';
alter table public.rfq_sends
  alter column status set default 'utworzone',
  add constraint rfq_sends_status check (status in ('utworzone', 'wysyłanie', 'wysłane', 'odrzucone')),
  add column content jsonb
    constraint rfq_sends_content_rozmiar check (content is null or (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 200000)),
  add column offer_status text
    constraint rfq_sends_offer_status check (offer_status in ('w przygotowaniu', 'oferta wysłana')),
  add column offer_status_at timestamptz,
  add column offer_status_by uuid references public.profiles (user_id) on delete set null;

create index rfq_sends_producent_czas on public.rfq_sends (producer_id, created_at);

comment on table public.rfq_sends is
  'Zapytania ofertowe: numer, konto, producent, adres BOK, treść, stan wysyłki i status od producenta. Klient czyta swoje, producent zapytania do swojego producenta; zapis tylko przez funkcje create_rfqs, claim_rfq_send, finish_rfq_send i set_offer_status.';

grant select on table public.rfq_sends to authenticated;

create policy "Klient widzi swoje zapytania" on public.rfq_sends
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Producent widzi zapytania do swojego producenta" on public.rfq_sends
  for select to authenticated
  using (producer_id = (select private.user_producer_id()));

-- ---------- 3. Utworzenie zapytań: zapis z treścią, numery, limit
drop function public.reserve_rfqs(uuid[]);
drop function private.reserve_rfqs(uuid[]);

-- Wejście: [{"producer_id": "…", "content": {"date": "…", "form": {…}, "lines": […], "total": 1099.4}}, …].
-- Wynik w tej samej kolejności: numer zapytania i adres BOK producenta z bazy.
create function private.create_rfqs(p_items jsonb)
returns table (producer_id uuid, rfq_number text, bok_email text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user uuid := (select auth.uid());
  v_count integer;
  v_used integer;
  v_core text;
  v_stamp text := to_char(now() at time zone 'Europe/Warsaw', 'YYYYMMDD');
  v_i integer := 0;
  v_item jsonb;
  v_producer uuid;
  v_bok text;
  v_number text;
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Zapytanie wymaga logowania z drugim składnikiem.' using errcode = 'insufficient_privilege';
  end if;
  if v_user is null or not coalesce((select private.is_client()), false) then
    raise exception 'To konto nie może tworzyć zapytań.' using errcode = 'insufficient_privilege';
  end if;
  v_count := case when jsonb_typeof(p_items) = 'array' then jsonb_array_length(p_items) else 0 end;
  if v_count = 0 or v_count > 20
     or (select count(distinct e ->> 'producer_id') from jsonb_array_elements(p_items) e) <> v_count
     or exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e -> 'content') is distinct from 'object') then
    raise exception 'Zapytanie ma błędną listę producentów.' using errcode = 'check_violation';
  end if;

  -- Jedno tworzenie zapytań konta naraz, żeby limit liczył się po kolei.
  perform pg_advisory_xact_lock(hashtext('partpark.wysylka.' || v_user::text));
  select count(*) into v_used
  from public.rfq_sends s
  where s.user_id = v_user and s.created_at > now() - interval '24 hours';
  if v_used + v_count > 20 then
    raise exception 'Limit 20 zapytań na dobę jest wyczerpany.' using errcode = 'check_violation', hint = 'limit';
  end if;

  v_core := lpad(nextval('private.rfq_number_seq')::text, 4, '0');
  for v_item in select e from jsonb_array_elements(p_items) e loop
    v_i := v_i + 1;
    v_producer := (v_item ->> 'producer_id')::uuid;
    -- Klient tworzy zapytanie tylko do producenta, który ma opublikowany produkt.
    if not exists (select 1 from public.products p where p.producer_id = v_producer and p.sbom_version is not null) then
      raise exception 'Nieznany producent.' using errcode = 'insufficient_privilege';
    end if;
    select pr.bok_email into v_bok from public.producers pr where pr.id = v_producer;
    v_number := 'RFQ-' || v_stamp || '-' || v_core || '-' || v_i;
    insert into public.rfq_sends (rfq_number, user_id, producer_id, bok_email, content)
    values (v_number, v_user, v_producer, v_bok, v_item -> 'content');
    producer_id := v_producer;
    rfq_number := v_number;
    bok_email := v_bok;
    return next;
  end loop;
end;
$$;

-- Przejęcie numeru przez funkcję wysyłki: jak wcześniej, ze stanem „utworzone”.
create or replace function private.claim_rfq_send(p_number text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bok text;
  v_producer uuid;
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Wysyłka wymaga logowania z drugim składnikiem.' using errcode = 'insufficient_privilege';
  end if;
  update public.rfq_sends s
  set status = 'wysyłanie'
  where s.rfq_number = p_number
    and s.user_id = (select auth.uid())
    and s.status = 'utworzone'
    and s.created_at > now() - interval '1 hour'
  returning s.bok_email, s.producer_id into v_bok, v_producer;
  if v_producer is null then
    raise exception 'Tego zapytania nie można wysłać.' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'bok_email', v_bok,
    'producer_name', (select pr.name from public.producers pr where pr.id = v_producer)
  );
end;
$$;

-- ---------- 4. Status od producenta
create function private.set_offer_status(p_number text, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Zmiana statusu wymaga logowania z drugim składnikiem.' using errcode = 'insufficient_privilege';
  end if;
  if p_status is not null and p_status not in ('w przygotowaniu', 'oferta wysłana') then
    raise exception 'Nieznany status zapytania.' using errcode = 'check_violation';
  end if;
  update public.rfq_sends s
  set offer_status = p_status,
      offer_status_at = now(),
      offer_status_by = (select auth.uid())
  where s.rfq_number = p_number and s.producer_id = (select private.user_producer_id());
  if not found then
    raise exception 'To konto nie może zmienić statusu tego zapytania.' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

revoke all on function private.set_product_thumbnail(uuid, text), private.create_rfqs(jsonb), private.set_offer_status(text, text)
  from public, anon;
grant execute on function private.set_product_thumbnail(uuid, text), private.create_rfqs(jsonb), private.set_offer_status(text, text)
  to authenticated;

-- Wejścia dla Data API. Działają z uprawnieniami wywołującego; całą pracę wykonują funkcje wyżej.
create function public.set_product_thumbnail(p_product uuid, p_thumbnail text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.set_product_thumbnail(p_product, p_thumbnail);
$$;

create function public.create_rfqs(p_items jsonb)
returns table (producer_id uuid, rfq_number text, bok_email text)
language sql
security invoker
set search_path = ''
as $$
  select * from private.create_rfqs(p_items);
$$;

create function public.set_offer_status(p_number text, p_status text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.set_offer_status(p_number, p_status);
$$;

revoke all on function public.set_product_thumbnail(uuid, text), public.create_rfqs(jsonb), public.set_offer_status(text, text)
  from public, anon;
grant execute on function public.set_product_thumbnail(uuid, text), public.create_rfqs(jsonb), public.set_offer_status(text, text)
  to authenticated;
