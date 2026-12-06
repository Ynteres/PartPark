-- PartPark: instrukcje wymiany części (SPEC: N9, ekran „Instrukcje” z prototypu).
--
-- Jedna instrukcja na część zamienną: czas, liczba osób, narzędzia, momenty dokręcenia, kroki
-- i ostrzeżenie. Pozycje „z kompletu” ekran bierze z tabeli `part_kit_items`.
-- Zasady jak w pozostałych tabelach: RLS, sam odczyt dla zalogowanych, nic dla `anon`,
-- każdy odczyt wymaga drugiego składnika (`aal2`). Instrukcję widzi ten, kto widzi część:
-- klient dla opublikowanych produktów, producent tylko dla swoich, administrator wszystkie.

create table public.part_instructions (
  part_id uuid primary key references public.parts (id) on delete cascade,
  title text not null,
  duration_min integer not null check (duration_min > 0),
  people integer not null default 1 check (people > 0),
  tools text[] not null default '{}',
  -- Momenty dokręcenia: [{"co": "Śruby mostka", "nm": "5–6"}].
  torques jsonb not null default '[]'::jsonb check (jsonb_typeof(torques) = 'array'),
  -- Kroki w kolejności wykonania: ["Zdejmij koło…", "…"].
  steps jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) > 0),
  warning text,
  created_at timestamptz not null default now()
);

-- Instrukcja wymiany dotyczy tylko części zamiennej.
create function private.part_instructions_tylko_czesc_zamienna()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.parts p where p.id = new.part_id and p.is_spare) then
    raise exception 'Instrukcję wymiany można dodać tylko do części zamiennej.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function private.part_instructions_tylko_czesc_zamienna() from public, anon, authenticated;

create trigger part_instructions_tylko_czesc_zamienna
before insert or update on public.part_instructions
for each row execute function private.part_instructions_tylko_czesc_zamienna();

revoke all on table public.part_instructions from public, anon, authenticated;
grant select on table public.part_instructions to authenticated;

alter table public.part_instructions enable row level security;

create policy "Wymagany drugi składnik" on public.part_instructions
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- Podzapytanie przechodzi przez reguły tabeli `parts`, a te przez reguły tabeli `products`.
create policy "Instrukcję widzi ten, kto widzi część" on public.part_instructions
  for select to authenticated
  using (
    exists (select 1 from public.parts p where p.id = part_instructions.part_id)
  );
