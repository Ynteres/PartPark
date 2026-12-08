-- PartPark: wysyłka zapytania e-mailem (SPEC: M6, US6), sekcja „Poczta” (M11, US10) i fikcyjne dane domyślne.
-- Decyzje właściciela PartPark z 2026-12-08.
--
-- Co dochodzi:
--   1. Konto, które dostaje rolę Klient, dostaje fikcyjne domyślne dane firmy, jeśli ich nie ma (wersja demo).
--      Wypełniane są tylko puste pola; dane wpisane wcześniej zostają. Aplikacja nadal nie ma prawa zapisu do tych pól.
--   2. Konto z rolą Producent zmienia adres BOK swojego producenta (ekran „Poczta” w sBoM Studio). Prawo zapisu
--      obejmuje wyłącznie kolumnę `bok_email`, a reguła dopuszcza tylko własnego producenta.
--   3. `rfq_sends`: krótki zapis wysłanych zapytań (numer, czas, konto, producent, adres BOK, stan) i limit
--      20 wysyłek na konto w ciągu doby. Zapytanie do dwóch producentów to dwie wysyłki. Numer nadaje baza.
--      Aplikacja nie ma żadnego prawa do tej tabeli: zapis i odczyt idą wyłącznie przez trzy funkcje niżej.
--   4. Funkcje dla wysyłki:
--      - `reserve_rfqs`: klient rezerwuje numery zapytań (jeden na producenta) i dostaje adresy BOK z bazy;
--      - `claim_rfq_send`: funkcja wysyłki (Supabase Edge Function, z tokenem klienta) przejmuje numer jeden raz
--        i dostaje adres BOK zapisany przy rezerwacji, więc adresata nie podaje przeglądarka;
--      - `finish_rfq_send`: funkcja wysyłki zapisuje wynik: wysłane albo odrzucone.
--      Każda funkcja wymaga drugiego składnika (`aal2`) i działa tylko na wierszach konta, które ją wywołuje.
--
-- Kolejność wdrożenia jest dowolna: strona z wcześniejszego wdrożenia tych funkcji i tabeli nie używa.

-- ---------- 1. Fikcyjne domyślne dane firmy dla konta z rolą Klient
create function private.profiles_dane_firmy_domyslne()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_client and (tg_op = 'INSERT' or not old.is_client) then
    new.company_name := coalesce(new.company_name, 'Serwis testowy');
    new.contact_person := coalesce(new.contact_person, 'Kierownik utrzymania ruchu');
    new.tax_id := coalesce(new.tax_id, '0000000000');
    new.phone := coalesce(new.phone, '000 000 000');
    new.contact_email := coalesce(new.contact_email, 'serwis@firma.example');
    new.delivery_address := coalesce(new.delivery_address, 'Hala 1, zakład testowy');
  end if;
  return new;
end;
$$;

revoke all on function private.profiles_dane_firmy_domyslne() from public, anon, authenticated;

create trigger profiles_dane_firmy_domyslne
before insert or update of is_client on public.profiles
for each row execute function private.profiles_dane_firmy_domyslne();

-- Konta, które już mają rolę Klient: tylko puste pola.
update public.profiles
set company_name = coalesce(company_name, 'Serwis testowy'),
    contact_person = coalesce(contact_person, 'Kierownik utrzymania ruchu'),
    tax_id = coalesce(tax_id, '0000000000'),
    phone = coalesce(phone, '000 000 000'),
    contact_email = coalesce(contact_email, 'serwis@firma.example'),
    delivery_address = coalesce(delivery_address, 'Hala 1, zakład testowy')
where is_client
  and (company_name is null or contact_person is null or tax_id is null or phone is null
       or contact_email is null or delivery_address is null);

comment on column public.profiles.company_name is
  'Domyślne dane firmy do formularza zapytania. Wpisuje administrator PartPark w panelu Supabase; konto z rolą Klient bez danych dostaje fikcyjne dane wersji demo.';

-- ---------- 2. Producent zmienia adres BOK swojego producenta
grant update (bok_email) on table public.producers to authenticated;

create policy "Producent zmienia adres BOK swojego producenta" on public.producers
  for update to authenticated
  using (id = (select private.user_producer_id()))
  with check (id = (select private.user_producer_id()));

comment on column public.producers.bok_email is
  'Adres biura obsługi klienta. Zmienia go konto z rolą Producent na ekranie „Poczta” w sBoM Studio albo administrator PartPark w panelu Supabase.';

-- ---------- 3. Zapis wysłanych zapytań
create sequence private.rfq_number_seq;

create table public.rfq_sends (
  id bigint generated always as identity primary key,
  rfq_number text not null unique,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  producer_id uuid not null references public.producers (id) on delete restrict,
  bok_email text,
  status text not null default 'zarezerwowane'
    constraint rfq_sends_status check (status in ('zarezerwowane', 'wysyłanie', 'wysłane', 'odrzucone')),
  detail text constraint rfq_sends_detail_dlugosc check (char_length(detail) <= 300),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index rfq_sends_konto_czas on public.rfq_sends (user_id, created_at);

comment on table public.rfq_sends is
  'Wysłane zapytania ofertowe: numer, konto, producent, adres BOK i stan. Aplikacja nie ma prawa do tabeli; zapis idzie przez reserve_rfqs, claim_rfq_send i finish_rfq_send.';

revoke all on table public.rfq_sends from public, anon, authenticated;
alter table public.rfq_sends enable row level security;

-- Jak każda tabela w `public`: drugi składnik przy każdej operacji. Innych reguł nie ma, bo aplikacja nie ma praw do tabeli.
create policy "Wymagany drugi składnik" on public.rfq_sends
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- ---------- 4. Funkcje wysyłki
-- Rezerwacja numerów: jeden numer na producenta, wspólny rdzeń dla jednego utworzenia (RFQ-RRRRMMDD-NNNN-k).
create function private.reserve_rfqs(p_producers uuid[])
returns table (producer_id uuid, rfq_number text, bok_email text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user uuid := (select auth.uid());
  v_count integer := coalesce(cardinality(p_producers), 0);
  v_used integer;
  v_core text;
  v_stamp text := to_char(now() at time zone 'Europe/Warsaw', 'YYYYMMDD');
  v_i integer := 0;
  v_producer uuid;
  v_bok text;
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Wysyłka wymaga logowania z drugim składnikiem.' using errcode = 'insufficient_privilege';
  end if;
  if v_user is null or not coalesce((select private.is_client()), false) then
    raise exception 'To konto nie może wysyłać zapytań.' using errcode = 'insufficient_privilege';
  end if;
  if v_count = 0 or v_count > 20 or (select count(distinct x) from unnest(p_producers) x) <> v_count then
    raise exception 'Zapytanie ma błędną listę producentów.' using errcode = 'check_violation';
  end if;

  -- Jedna rezerwacja konta naraz, żeby limit liczył się po kolei.
  perform pg_advisory_xact_lock(hashtext('partpark.wysylka.' || v_user::text));
  select count(*) into v_used
  from public.rfq_sends s
  where s.user_id = v_user and s.created_at > now() - interval '24 hours';
  if v_used + v_count > 20 then
    raise exception 'Limit 20 zapytań na dobę jest wyczerpany.' using errcode = 'check_violation', hint = 'limit';
  end if;

  v_core := lpad(nextval('private.rfq_number_seq')::text, 4, '0');
  foreach v_producer in array p_producers loop
    v_i := v_i + 1;
    -- Klient wysyła zapytanie tylko do producenta, który ma opublikowany produkt.
    if not exists (select 1 from public.products p where p.producer_id = v_producer and p.sbom_version is not null) then
      raise exception 'Nieznany producent.' using errcode = 'insufficient_privilege';
    end if;
    select pr.bok_email into v_bok from public.producers pr where pr.id = v_producer;
    producer_id := v_producer;
    rfq_number := 'RFQ-' || v_stamp || '-' || v_core || '-' || v_i;
    bok_email := v_bok;
    insert into public.rfq_sends (rfq_number, user_id, producer_id, bok_email)
    values ('RFQ-' || v_stamp || '-' || v_core || '-' || v_i, v_user, v_producer, v_bok);
    return next;
  end loop;
end;
$$;

-- Przejęcie numeru przez funkcję wysyłki: tylko własny numer, tylko raz i najpóźniej godzinę po rezerwacji.
create function private.claim_rfq_send(p_number text)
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
    and s.status = 'zarezerwowane'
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

-- Wynik wysyłki. Zmienia tylko numer, który funkcja wysyłki przejęła.
create function private.finish_rfq_send(p_number text, p_sent boolean, p_detail text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Wysyłka wymaga logowania z drugim składnikiem.' using errcode = 'insufficient_privilege';
  end if;
  update public.rfq_sends s
  set status = case when p_sent then 'wysłane' else 'odrzucone' end,
      detail = left(p_detail, 300),
      finished_at = now()
  where s.rfq_number = p_number
    and s.user_id = (select auth.uid())
    and s.status = 'wysyłanie';
end;
$$;

revoke all on function private.reserve_rfqs(uuid[]), private.claim_rfq_send(text), private.finish_rfq_send(text, boolean, text)
  from public, anon;
grant execute on function private.reserve_rfqs(uuid[]), private.claim_rfq_send(text), private.finish_rfq_send(text, boolean, text)
  to authenticated;

-- Wejścia dla Data API. Działają z uprawnieniami wywołującego; całą pracę wykonują funkcje wyżej.
create function public.reserve_rfqs(p_producers uuid[])
returns table (producer_id uuid, rfq_number text, bok_email text)
language sql
security invoker
set search_path = ''
as $$
  select * from private.reserve_rfqs(p_producers);
$$;

create function public.claim_rfq_send(p_number text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.claim_rfq_send(p_number);
$$;

create function public.finish_rfq_send(p_number text, p_sent boolean, p_detail text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.finish_rfq_send(p_number, p_sent, p_detail);
$$;

revoke all on function public.reserve_rfqs(uuid[]), public.claim_rfq_send(text), public.finish_rfq_send(text, boolean, text)
  from public, anon;
grant execute on function public.reserve_rfqs(uuid[]), public.claim_rfq_send(text), public.finish_rfq_send(text, boolean, text)
  to authenticated;
