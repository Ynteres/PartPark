-- Funkcję `public.rls_auto_enable()` tworzy Supabase, gdy przy zakładaniu projektu zaznaczono
-- „Enable RLS on new tables automatically”. Uruchamia ją wyzwalacz zdarzeń `ensure_rls`, który
-- włącza RLS na każdej nowej tabeli. Funkcja ma SECURITY DEFINER i leży w schemacie wystawionym
-- przez Data API, a domyślnie może ją wywołać każdy. Odbieram to prawo: wyzwalacz działa dalej.
--
-- W bazie bez tej funkcji (praca lokalna, testy) migracja nic nie robi.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
