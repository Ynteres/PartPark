-- PartPark MVP: jedno konto może mieć kilka ról (SPEC: M12, US11).
--
-- Co się zmienia:
--   1. Role konta to trzy niezależne cechy profilu zamiast jednej kolumny `role`:
--        administrator = `is_administrator`,
--        klient        = `is_client`,
--        producent     = przypisany producent (`producer_id`).
--      Konto może mieć dowolny ich zestaw. Uprawnienia się sumują: baza pokazuje kontu to,
--      na co pozwala każda z jego ról.
--   2. Administrator PartPark zmienia w aplikacji tylko `is_client` i `producer_id`, na każdym koncie, także swoim.
--      Kolumny `is_administrator` aplikacja nie może zmienić wcale: nie ma do niej prawa zapisu.
--      Rolę administratora nadaje się w panelu Supabase.
--   3. Kolumna `role` zostaje do następnej migracji jako wartość pochodna (jedna, „najważniejsza” rola),
--      żeby wdrożona wcześniej wersja strony działała do czasu wdrożenia nowej. Nikt jej nie zapisuje.
--
-- Bez zmian: RLS na każdej tabeli, nic dla `anon`, każda operacja wymaga drugiego składnika (`aal2`).

alter table public.profiles
  add column is_administrator boolean not null default false,
  add column is_client boolean not null default false,
  -- Rolę producenta wyznacza teraz sam przypisany producent.
  drop constraint profiles_producent_ma_producenta;

update public.profiles
set is_administrator = (role = 'administrator'),
    is_client = (role = 'klient')
where role is not null;

comment on column public.profiles.is_administrator is 'Rola administratora PartPark. Aplikacja nie ma prawa zapisu do tej kolumny.';
comment on column public.profiles.is_client is 'Rola klienta: katalog opublikowanych produktów.';
comment on column public.profiles.producer_id is 'Rola producenta (właściciela produktu): konto należy do tego producenta.';
comment on column public.profiles.role is 'Wartość pochodna dla starszej wersji strony. Do usunięcia w migracji porządkowej.';

-- Funkcje pomocnicze dla reguł dostępu. Zwracają dane wyłącznie zalogowanego konta.
create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_administrator from public.profiles p where p.user_id = (select auth.uid())), false);
$$;

create function private.is_client()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_client from public.profiles p where p.user_id = (select auth.uid())), false);
$$;

revoke all on function private.is_admin(), private.is_client() from public, anon;
grant execute on function private.is_admin(), private.is_client() to authenticated;

-- Kolumna `role` jako wartość pochodna: administrator, potem producent, potem klient.
create function private.profiles_rola_pochodna()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.role := case
    when new.is_administrator then 'administrator'::public.app_role
    when new.producer_id is not null then 'producent'::public.app_role
    when new.is_client then 'klient'::public.app_role
  end;
  return new;
end;
$$;

revoke all on function private.profiles_rola_pochodna() from public, anon, authenticated;

-- Nazwa wyzwalacza jest alfabetycznie przed `profiles_zapisz_zmiane_roli`, więc działa pierwszy.
create trigger profiles_rola_pochodna
before insert or update on public.profiles
for each row execute function private.profiles_rola_pochodna();

-- Ślad zmiany ról: kiedy i kto.
create or replace function private.profiles_zapisz_zmiane_roli()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_administrator is distinct from old.is_administrator
     or new.is_client is distinct from old.is_client
     or new.producer_id is distinct from old.producer_id then
    new.role_changed_at := now();
    new.role_changed_by := (select auth.uid());
  end if;
  return new;
end;
$$;

-- Nieużywana tabela `client_product_access`: jej wyzwalacz czytał kolumnę `role`.
create or replace function private.client_product_access_tylko_klient()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p where p.user_id = new.client_id and p.is_client
  ) then
    raise exception 'Dostęp do produktu można nadać tylko kontu z rolą klient.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- Prawo zapisu: tylko rola klienta i przypisanie producenta. Kolumny `role` i `is_administrator` są poza zasięgiem aplikacji.
revoke update (role, producer_id) on table public.profiles from authenticated;
grant update (is_client, producer_id) on table public.profiles to authenticated;

-- Reguły, które czytały jedną rolę, czytają teraz cechy profilu.
drop policy "Administrator nadaje role klienta i producenta" on public.profiles;
drop policy "Administrator widzi profile" on public.profiles;
drop policy "Administrator widzi dostęp" on public.client_product_access;
drop policy "Administrator widzi produkty" on public.products;
drop policy "Administrator widzi producentów" on public.producers;
drop policy "Administrator widzi indeksy" on public.service_items;
drop policy "Klient widzi opublikowane produkty" on public.products;
drop policy "Klient widzi producentów opublikowanych produktów" on public.producers;

-- Zmienia wyłącznie administrator. Które kolumny wolno zmienić, rozstrzyga `grant update` wyżej.
create policy "Administrator nadaje role klienta i producenta" on public.profiles
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "Administrator widzi profile" on public.profiles
  for select to authenticated
  using ((select private.is_admin()));

create policy "Administrator widzi dostęp" on public.client_product_access
  for select to authenticated
  using ((select private.is_admin()));

create policy "Administrator widzi produkty" on public.products
  for select to authenticated
  using ((select private.is_admin()));

create policy "Administrator widzi producentów" on public.producers
  for select to authenticated
  using ((select private.is_admin()));

create policy "Administrator widzi indeksy" on public.service_items
  for select to authenticated
  using ((select private.is_admin()));

create policy "Klient widzi opublikowane produkty" on public.products
  for select to authenticated
  using (
    sbom_version is not null
    and (select private.is_client())
  );

create policy "Klient widzi producentów opublikowanych produktów" on public.producers
  for select to authenticated
  using (
    (select private.is_client())
    and exists (
      select 1
      from public.products pr
      where pr.producer_id = producers.id
        and pr.sbom_version is not null
    )
  );

-- Wiersze sprzed migracji: przeliczenie wartości pochodnej (bez zmiany, ale już przez wyzwalacz).
update public.profiles set is_client = is_client;
