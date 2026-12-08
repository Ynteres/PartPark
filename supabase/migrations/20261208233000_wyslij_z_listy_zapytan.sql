-- PartPark: przycisk „Wyślij” i „Wyślij ponownie” na liście „Moje zapytania” i na ekranie „Potwierdzenie”.
-- Decyzja właściciela PartPark z 2026-12-08.
--
-- Co się zmienia:
--   1. Zapytanie da się wysłać także później, nie tylko w godzinie po utworzeniu: treść jest w bazie, więc pliki
--      odtwarza przeglądarka z zapisanego zapytania.
--   2. Zapytanie, którego wysyłka się nie udała („odrzucone”), da się wysłać ponownie. Zapytanie, którego wysyłka
--      utknęła („wysyłanie” dłużej niż 5 minut, np. po zerwanym połączeniu), też.
--   3. Każde zapytanie ma najwyżej 5 prób wysyłki (`send_attempts`), żeby jedno konto nie zasypało skrzynki BOK.
--   4. Przy każdej próbie adres BOK jest brany na nowo od producenta: po zmianie adresu w sekcji „Poczta”
--      niewysłane zapytanie wychodzi już na nowy adres.
--   5. Funkcja zwraca też numer próby (`attempt`); funkcja wysyłki składa z niego klucz idempotencji usługi pocztowej.
--
-- Kolejność wdrożenia: najpierw ta migracja, potem strona i funkcja wysyłki. Wcześniejsza strona i funkcja działają
-- z nią bez zmian (podpis funkcji `claim_rfq_send` jest ten sam, a pole `attempt` jest dodatkowe).

alter table public.rfq_sends
  add column send_attempts integer not null default 0
    constraint rfq_sends_send_attempts check (send_attempts between 0 and 5),
  add column claimed_at timestamptz;

comment on column public.rfq_sends.send_attempts is 'Liczba prób wysyłki e-mailem, najwyżej 5.';
comment on column public.rfq_sends.claimed_at is 'Kiedy funkcja wysyłki przejęła zapytanie przy ostatniej próbie.';

-- Zapytania, które funkcja wysyłki już raz przejęła, mają za sobą jedną próbę.
update public.rfq_sends set send_attempts = 1 where status <> 'utworzone';

create or replace function private.claim_rfq_send(p_number text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bok text;
  v_producer uuid;
  v_attempt integer;
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Wysyłka wymaga logowania z drugim składnikiem.' using errcode = 'insufficient_privilege';
  end if;
  update public.rfq_sends s
  set status = 'wysyłanie',
      send_attempts = s.send_attempts + 1,
      claimed_at = now(),
      bok_email = (select pr.bok_email from public.producers pr where pr.id = s.producer_id)
  where s.rfq_number = p_number
    and s.user_id = (select auth.uid())
    and s.send_attempts < 5
    and (s.status in ('utworzone', 'odrzucone')
         or (s.status = 'wysyłanie' and s.claimed_at < now() - interval '5 minutes'))
  returning s.bok_email, s.producer_id, s.send_attempts into v_bok, v_producer, v_attempt;
  if v_producer is null then
    if exists (
      select 1 from public.rfq_sends s
      where s.rfq_number = p_number and s.user_id = (select auth.uid()) and s.send_attempts >= 5 and s.status <> 'wysłane'
    ) then
      raise exception 'Limit 5 prób wysyłki tego zapytania jest wyczerpany.' using errcode = 'insufficient_privilege', hint = 'attempts';
    end if;
    raise exception 'Tego zapytania nie można wysłać.' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'bok_email', v_bok,
    'producer_name', (select pr.name from public.producers pr where pr.id = v_producer),
    'attempt', v_attempt
  );
end;
$$;
