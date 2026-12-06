-- PartPark MVP: nowy produkt z importu pliku STEP (SPEC: M8; US7 K2–K4).
--
-- Plik STEP zamienia się na model w przeglądarce producenta. Baza dostaje gotowe elementy:
--   1. `import_model`: zakłada szkic produktu, czyli produkt bez wersji sBoM. Klient szkicu nie widzi.
--   2. `import_parts`: dopisuje elementy modelu do szkicu, partiami. Żaden element nie jest częścią zamienną:
--      części zatwierdza właściciel produktu w przeglądzie, a do klientów trafiają po publikacji.
--   3. `delete_draft_model`: usuwa szkic, np. po nieudanym imporcie. Opublikowanego produktu usunąć się nie da.
--
-- Wszystkie trzy funkcje działają tylko dla konta z rolą „producent”, tylko na produktach jego producenta
-- i tylko z drugim składnikiem (`aal2`). Aplikacja nadal nie ma prawa zapisu do `products` ani `parts`.

create function private.studio_producer()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_producer uuid;
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Ta operacja wymaga logowania z drugim składnikiem.' using errcode = 'insufficient_privilege';
  end if;
  v_producer := (select private.user_producer_id());
  if v_producer is null then
    raise exception 'To konto nie może zmieniać modeli.' using errcode = 'insufficient_privilege';
  end if;
  return v_producer;
end;
$$;

revoke all on function private.studio_producer() from public, anon, authenticated;

create function private.import_model(p_code text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_producer uuid := private.studio_producer();
  v_code text := btrim(coalesce(p_code, ''));
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if v_code = '' or v_name = '' or length(v_code) > 40 or length(v_name) > 120 then
    raise exception 'Podaj kod produktu (do 40 znaków) i nazwę (do 120 znaków).' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.products pr where pr.producer_id = v_producer and pr.code = v_code) then
    raise exception 'Produkt o kodzie % już istnieje.', v_code using errcode = 'unique_violation';
  end if;
  insert into public.products (producer_id, code, name) values (v_producer, v_code, v_name) returning id into v_id;
  return v_id;
end;
$$;

-- Wejście: [{"key": "e1", "name": "Platforma", "explode": [0, 0.2, 0], "geometry": [ … ]}, …].
create function private.import_parts(p_product uuid, p_parts jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_producer uuid := private.studio_producer();
  v_have integer;
  v_added integer;
begin
  if not exists (
    select 1 from public.products pr
    where pr.id = p_product and pr.producer_id = v_producer and pr.sbom_version is null
  ) then
    raise exception 'Elementy można dopisać tylko do własnego szkicu.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) = 0 then
    raise exception 'Brak elementów do zapisania.' using errcode = 'check_violation';
  end if;

  select count(*) into v_have from public.parts p where p.product_id = p_product;
  if v_have + jsonb_array_length(p_parts) > 500 then
    raise exception 'Model może mieć najwyżej 500 elementów.' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_parts) e
    where coalesce(btrim(e.value ->> 'key'), '') = '' or coalesce(btrim(e.value ->> 'name'), '') = ''
       or jsonb_typeof(e.value -> 'geometry') is distinct from 'array'
       or jsonb_typeof(e.value -> 'explode') is distinct from 'array' or jsonb_array_length(e.value -> 'explode') <> 3
       or length((e.value -> 'geometry')::text) > 4000000
  ) then
    raise exception 'Element modelu ma błędne dane albo jest zbyt szczegółowy.' using errcode = 'check_violation';
  end if;

  insert into public.parts (product_id, key, group_name, name, is_spare, explode, geometry, sort_order)
  select p_product, btrim(e.value ->> 'key'), 'Import STEP', left(btrim(e.value ->> 'name'), 120), false,
         array(select x::real from jsonb_array_elements_text(e.value -> 'explode') x),
         e.value -> 'geometry', v_have + e.ordinality
  from jsonb_array_elements(p_parts) with ordinality e;
  get diagnostics v_added = row_count;
  return v_added;
end;
$$;

create function private.delete_draft_model(p_product uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_producer uuid := private.studio_producer();
begin
  delete from public.products pr
  where pr.id = p_product and pr.producer_id = v_producer and pr.sbom_version is null;
  if not found then
    raise exception 'Usunąć można tylko własny szkic, czyli model bez opublikowanej wersji.' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

revoke all on function private.import_model(text, text), private.import_parts(uuid, jsonb), private.delete_draft_model(uuid) from public, anon;
grant execute on function private.import_model(text, text), private.import_parts(uuid, jsonb), private.delete_draft_model(uuid) to authenticated;

-- Wejścia dla Data API. Działają z uprawnieniami wywołującego; pracę wykonują funkcje wyżej.
create function public.import_model(p_code text, p_name text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.import_model(p_code, p_name); $$;

create function public.import_parts(p_product uuid, p_parts jsonb)
returns integer language sql security invoker set search_path = ''
as $$ select private.import_parts(p_product, p_parts); $$;

create function public.delete_draft_model(p_product uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.delete_draft_model(p_product); $$;

revoke all on function public.import_model(text, text), public.import_parts(uuid, jsonb), public.delete_draft_model(uuid) from public, anon;
grant execute on function public.import_model(text, text), public.import_parts(uuid, jsonb), public.delete_draft_model(uuid) to authenticated;
