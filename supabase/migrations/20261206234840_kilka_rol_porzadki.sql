-- PartPark MVP: porządki po migracji „kilka ról na koncie”.
--
-- Wykonać dopiero wtedy, gdy wdrożona strona jest w wersji, która czyta `is_administrator`, `is_client` i `producer_id`.
-- Starsza wersja strony czytała kolumnę `role` i po tej migracji nie rozpozna roli konta.
--
-- Usuwa: kolumnę `role` z wyzwalaczem, który ją wyliczał, funkcję `private.user_role()` i typ `app_role`.
-- Żadna reguła dostępu z nich nie korzysta.

drop trigger profiles_rola_pochodna on public.profiles;
drop function private.profiles_rola_pochodna();
drop function private.user_role();
alter table public.profiles drop column role;
drop type public.app_role;
