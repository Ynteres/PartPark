-- PartPark: dane do zapytania ofertowego (SPEC: US5 i US6, ekrany K3 „Zapytanie” i K4 „Potwierdzenie”).
--
-- Co dochodzi:
--   1. `producers.bok_email`: adres biura obsługi klienta (BOK) producenta. Klient widzi go w grupie producenta
--      na ekranie „Zapytanie”, na ekranie „Potwierdzenie” i w plikach PDF i XML. Dopóki nie ma modułu administratora
--      producenta (M11, sekcja „Poczta”), adres wpisuje administrator PartPark w panelu Supabase.
--   2. Sześć pól domyślnych danych firmy w `profiles` (SPEC, sekcja 2, „Dane firmy”): firma, osoba kontaktowa, NIP,
--      telefon, e-mail i adres dostawy. Wpisuje je administrator PartPark w panelu Supabase. Zmiana w formularzu
--      zapytania dotyczy jednego zapytania, więc aplikacja nie dostaje prawa zapisu do tych kolumn.
--   3. Przykładowe adresy BOK producentów, którzy są już w bazie. Dane fikcyjne w domenie .example, która nie
--      przyjmuje poczty; administrator PartPark zmienia je w panelu Supabase.
--
-- Bez zmian: RLS na każdej tabeli, reguły dostępu i prawa zapisu. Prawo odczytu tabel jest nadane na całą tabelę,
-- więc obejmuje nowe kolumny. Klient czyta producenta przez regułę „Klient widzi producentów opublikowanych
-- produktów”, a domyślne dane firmy tylko ze swojego profilu (reguła „Własny profil”; administrator widzi wszystkie).
-- Aplikacja z wcześniejszego wdrożenia tych kolumn nie czyta, więc kolejność wdrożenia strony i bazy jest dowolna.

alter table public.producers
  add column bok_email text
    constraint producers_bok_email_format check (bok_email is null or bok_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');

alter table public.profiles
  add column company_name text constraint profiles_company_name_dlugosc check (char_length(company_name) <= 200),
  add column contact_person text constraint profiles_contact_person_dlugosc check (char_length(contact_person) <= 200),
  add column tax_id text constraint profiles_tax_id_dlugosc check (char_length(tax_id) <= 40),
  add column phone text constraint profiles_phone_dlugosc check (char_length(phone) <= 40),
  add column contact_email text constraint profiles_contact_email_dlugosc check (char_length(contact_email) <= 200),
  add column delivery_address text constraint profiles_delivery_address_dlugosc check (char_length(delivery_address) <= 300);

comment on column public.producers.bok_email is
  'Adres biura obsługi klienta. Do czasu sekcji „Poczta” w module administratora producenta wpisuje go administrator PartPark w panelu Supabase.';
comment on column public.profiles.company_name is 'Domyślne dane firmy do formularza zapytania. Wpisuje administrator PartPark w panelu Supabase.';

update public.producers
set bok_email = 'bok@' || replace(lower(name), ' ', '-') || '.example'
where bok_email is null;
