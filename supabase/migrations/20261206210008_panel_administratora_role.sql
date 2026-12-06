-- PartPark MVP: panel administratora w aplikacji (SPEC: M2, M12).
--
-- Co się zmienia:
--   1. Każde konto dostaje wiersz w `profiles` w chwili założenia (wyzwalacz na `auth.users`).
--      Nowe konto nie ma roli, więc po zalogowaniu nie widzi żadnych danych.
--   2. Administrator PartPark nadaje w aplikacji rolę „klient” albo „producent” (albo ją zdejmuje).
--      Roli „administrator” nie da się nadać ani zdjąć przez aplikację: robi się to w panelu Supabase.
--   3. Klient widzi wszystkie produkty z opublikowaną wersją sBoM, a nie tylko wskazane.
--      Tabela `client_product_access` zostaje, ale żadna reguła już z niej nie korzysta.
--   4. Producent nadal widzi wyłącznie dane swojego producenta (reguły z poprzednich migracji).
--
-- Bez zmian: RLS na każdej tabeli, nic dla `anon`, każda operacja wymaga drugiego składnika (`aal2`).

alter table public.profiles
  add column email text,
  add column role_changed_at timestamptz,
  -- Kto ostatnio zmienił rolę. Bez klucza obcego: wpis ma przetrwać usunięcie konta administratora.
  add column role_changed_by uuid,
  alter column role drop not null,
  drop constraint profiles_producent_ma_producenta,
  -- Stary zapis `(role = 'producent') = (...)` przepuszczałby pustą rolę z przypisanym producentem.
  add constraint profiles_producent_ma_producenta
    check ((role is not distinct from 'producent'::public.app_role) = (producer_id is not null));

comment on table public.client_product_access is
  'Nieużywana od migracji 20261206210008: klient widzi wszystkie opublikowane produkty.';

-- Profil dla każdego konta. SECURITY DEFINER jest potrzebne, bo wiersz w `auth.users`
-- zapisuje usługa logowania, która nie ma uprawnień do tabel w schemacie `public`.
-- Funkcja niczego nie czyta z żądania: przepisuje tylko identyfikator i e-mail nowego konta.
create function private.auth_users_zaloz_profil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, email)
  values (new.id, new.email)
  on conflict (user_id) do update set email = excluded.email;
  return new;
end;
$$;

revoke all on function private.auth_users_zaloz_profil() from public, anon, authenticated;

create trigger partpark_zaloz_profil
after insert or update of email on auth.users
for each row execute function private.auth_users_zaloz_profil();

-- Konta założone przed tą migracją.
insert into public.profiles (user_id, email)
select u.id, u.email
from auth.users u
on conflict (user_id) do update set email = excluded.email;

-- Ślad zmiany roli: kiedy i kto.
create function private.profiles_zapisz_zmiane_roli()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role or new.producer_id is distinct from old.producer_id then
    new.role_changed_at := now();
    new.role_changed_by := (select auth.uid());
  end if;
  return new;
end;
$$;

revoke all on function private.profiles_zapisz_zmiane_roli() from public, anon, authenticated;

create trigger profiles_zapisz_zmiane_roli
before update on public.profiles
for each row execute function private.profiles_zapisz_zmiane_roli();

-- Aplikacja może zmienić tylko dwie kolumny profilu. Wstawiać i usuwać profili nadal nie może.
grant update (role, producer_id) on table public.profiles to authenticated;

-- Zmienia wyłącznie administrator, wyłącznie cudze konto i wyłącznie konto, które nie jest administratorem.
-- Nowa wartość to „klient”, „producent” albo brak roli.
create policy "Administrator nadaje role klienta i producenta" on public.profiles
  for update to authenticated
  using (
    (select private.user_role()) = 'administrator'
    and user_id <> (select auth.uid())
    and role is distinct from 'administrator'::public.app_role
  )
  with check (
    (select private.user_role()) = 'administrator'
    and user_id <> (select auth.uid())
    and role is distinct from 'administrator'::public.app_role
  );

-- Klient widzi każdy produkt z opublikowaną wersją sBoM.
drop policy "Klient widzi wskazane produkty" on public.products;

create policy "Klient widzi opublikowane produkty" on public.products
  for select to authenticated
  using (
    sbom_version is not null
    and (select private.user_role()) = 'klient'
  );

-- Klient widzi producentów, którzy mają opublikowany produkt.
drop policy "Klient widzi producentów swoich produktów" on public.producers;

create policy "Klient widzi producentów opublikowanych produktów" on public.producers
  for select to authenticated
  using (
    (select private.user_role()) = 'klient'
    and exists (
      select 1
      from public.products pr
      where pr.producer_id = producers.id
        and pr.sbom_version is not null
    )
  );
