-- Dane pilotażu do pracy lokalnej i do pierwszego uruchomienia: trzech producentów i trzy produkty
-- z prototypu w wersji 12. Dane są fikcyjne. Kont użytkowników tu nie ma: zakłada je administrator
-- PartPark zaproszeniem w panelu Supabase (opis w app/README.md).

insert into public.producers (name) values
  ('Producent B'),
  ('Producent C'),
  ('Producent D')
on conflict (name) do nothing;

insert into public.products (producer_id, code, name)
select p.id, v.code, v.name
from (values
  ('Producent B', 'PT-2500', 'Wózek paletowy ręczny PT 2500'),
  ('Producent C', 'ER-300', 'Krzesło obrotowe Ergo 300'),
  ('Producent D', 'HT-50-160', 'Pompa odśrodkowa HT 50-160')
) as v (producer, code, name)
join public.producers p on p.name = v.producer
on conflict (producer_id, code) do nothing;
