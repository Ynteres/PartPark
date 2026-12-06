-- PartPark MVP: role kont, dostęp klienta do wybranych produktów i reguły dostępu (SPEC: M1, M2, M12).
--
-- Zasady:
--   1. Każda tabela ma włączone RLS. Rola `anon` nie ma żadnych uprawnień.
--   2. Rola `authenticated` ma tylko SELECT. Konta, role i dostęp nadaje administrator PartPark
--      w panelu Supabase (SPEC, M12), a nie aplikacja.
--   3. Każdy odczyt wymaga drugiego składnika: polityka restrykcyjna sprawdza `aal2` w tokenie.
--   4. Rolę konta trzyma tabela `profiles`, a nie metadane użytkownika, które użytkownik może zmienić.

create schema if not exists private;

create type public.app_role as enum ('klient', 'producent', 'administrator');

create table public.producers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  producer_id uuid not null references public.producers (id) on delete restrict,
  code text not null,
  name text not null,
  created_at timestamptz not null default now(),
  unique (producer_id, code)
);

-- Jedno konto ma jedną rolę. Konto producenta (właściciel produktu w sBoM Studio) należy do jednego producenta.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null,
  producer_id uuid references public.producers (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint profiles_producent_ma_producenta check ((role = 'producent') = (producer_id is not null))
);

-- Klient widzi tylko produkty, które wskazał mu administrator PartPark.
create table public.client_product_access (
  client_id uuid not null references public.profiles (user_id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  granted_at timestamptz not null default now(),
  primary key (client_id, product_id)
);

create index products_producer_id_idx on public.products (producer_id);
create index profiles_producer_id_idx on public.profiles (producer_id);
create index client_product_access_product_id_idx on public.client_product_access (product_id);

-- Dostęp do produktu można nadać tylko kontu z rolą „klient”.
create function private.client_product_access_tylko_klient()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p where p.user_id = new.client_id and p.role = 'klient'
  ) then
    raise exception 'Dostęp do produktu można nadać tylko kontu z rolą klient.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger client_product_access_tylko_klient
before insert or update on public.client_product_access
for each row execute function private.client_product_access_tylko_klient();

-- Funkcje pomocnicze dla polityk. Są w schemacie `private`, którego Data API nie wystawia.
-- SECURITY DEFINER jest potrzebne, żeby polityka tabeli `profiles` nie odwoływała się do samej siebie.
-- Obie funkcje zwracają dane wyłącznie zalogowanego konta.
create function private.user_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.user_id = (select auth.uid());
$$;

create function private.user_producer_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.producer_id from public.profiles p where p.user_id = (select auth.uid());
$$;

revoke all on schema private from public, anon;
revoke all on all functions in schema private from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.user_role() to authenticated;
grant execute on function private.user_producer_id() to authenticated;

-- Uprawnienia do tabel: nic dla `anon`, sam odczyt dla `authenticated`.
revoke all on table public.producers, public.products, public.profiles, public.client_product_access
  from public, anon, authenticated;
grant select on table public.producers, public.products, public.profiles, public.client_product_access
  to authenticated;

alter table public.producers enable row level security;
alter table public.products enable row level security;
alter table public.profiles enable row level security;
alter table public.client_product_access enable row level security;

-- Drugi składnik jest wymagany przy każdej operacji (polityki restrykcyjne).
create policy "Wymagany drugi składnik" on public.producers
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

create policy "Wymagany drugi składnik" on public.products
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

create policy "Wymagany drugi składnik" on public.profiles
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

create policy "Wymagany drugi składnik" on public.client_product_access
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- Profil: każdy widzi swój, administrator wszystkie.
create policy "Własny profil" on public.profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Administrator widzi profile" on public.profiles
  for select to authenticated
  using ((select private.user_role()) = 'administrator');

-- Dostęp do produktów: klient widzi swoje wpisy, administrator wszystkie.
create policy "Klient widzi swój dostęp" on public.client_product_access
  for select to authenticated
  using (client_id = (select auth.uid()));

create policy "Administrator widzi dostęp" on public.client_product_access
  for select to authenticated
  using ((select private.user_role()) = 'administrator');

-- Produkty: klient tylko wskazane, producent tylko swoje, administrator wszystkie.
create policy "Klient widzi wskazane produkty" on public.products
  for select to authenticated
  using (
    exists (
      select 1
      from public.client_product_access a
      where a.product_id = products.id
        and a.client_id = (select auth.uid())
    )
  );

create policy "Producent widzi swoje produkty" on public.products
  for select to authenticated
  using (producer_id = (select private.user_producer_id()));

create policy "Administrator widzi produkty" on public.products
  for select to authenticated
  using ((select private.user_role()) = 'administrator');

-- Producenci: klient widzi producentów swoich produktów, producent siebie, administrator wszystkich.
create policy "Klient widzi producentów swoich produktów" on public.producers
  for select to authenticated
  using (
    exists (
      select 1
      from public.products pr
      join public.client_product_access a on a.product_id = pr.id
      where pr.producer_id = producers.id
        and a.client_id = (select auth.uid())
    )
  );

create policy "Producent widzi swojego producenta" on public.producers
  for select to authenticated
  using (id = (select private.user_producer_id()));

create policy "Administrator widzi producentów" on public.producers
  for select to authenticated
  using ((select private.user_role()) = 'administrator');
