# Aplikacja PartPark (MVP)

Pierwszy krok aplikacji MVP: logowanie z drugim składnikiem dla trzech ról. Kolejne ekrany (model serwisowy, zapytanie ofertowe, sBoM Studio) dochodzą w następnych krokach.

| Rola | Co widzi po zalogowaniu |
|---|---|
| Klient | Katalog: tylko produkty, do których administrator PartPark nadał mu dostęp |
| Producent (właściciel produktu) | sBoM Studio · Repozytorium: produkty swojego producenta |
| Administrator platformy | Stan platformy: liczba kont według ról i wszystkie produkty, bez edycji |

Zakres opisuje [SPEC.md](../SPEC.md) (M1, M2, M12, US1, US11), a wygląd [DESIGN.md](../DESIGN.md), sekcja 6.14.

**Stan na 2026-12-05:** kod i baza są gotowe i sprawdzone testami. Aplikacja nie jest jeszcze połączona z projektem Supabase ani wdrożona.

## Jak to jest zabezpieczone

- **Hasło i kod.** Logowanie e-mailem i hasłem, potem kod z aplikacji uwierzytelniającej (TOTP). Przy pierwszym logowaniu konto musi dodać aplikację uwierzytelniającą.
- **Baza pilnuje dostępu, nie ekran.** Każda tabela ma włączone RLS. Polityka restrykcyjna wymaga poziomu `aal2`, więc bez kodu z aplikacji baza nie zwraca żadnego wiersza. Zalogowany użytkownik ma tylko odczyt.
- **Rola jest w tabeli `profiles`**, a nie w metadanych użytkownika, które użytkownik mógłby zmienić. Klient widzi produkty z tabeli `client_product_access`, producent produkty swojego producenta, administrator wszystko.
- **Nie ma rejestracji ani samodzielnego resetu hasła.** Konta zakłada administrator PartPark zaproszeniem. Nowy użytkownik dostaje jednorazowy link i sam ustawia hasło (co najmniej 12 znaków). Hasło nigdy nie idzie pocztą.
- **Ekran nie zdradza, czy konto istnieje.** Zły e-mail i złe hasło dają ten sam komunikat.
- **Sesja żyje w jednej karcie** (`sessionStorage`) i znika po jej zamknięciu. Po 30 minutach bezczynności aplikacja wylogowuje.
- **Nagłówki z `vercel.json`:** Content-Security-Policy bez skryptów i stylów spoza własnej domeny, HSTS, zakaz osadzania w ramce, brak nagłówka Referer.
- **W przeglądarce jest tylko klucz publiczny** (`sb_publishable_…`). Klucza `secret` aplikacja nie używa.

## Pliki

| Plik | Co zawiera |
|---|---|
| `src/lib/supabase.ts` | Klient Supabase i odczyt linku z e-maila |
| `src/lib/auth.ts` | Kolejność ekranów, komunikaty, potwierdzenie kodu, wylogowanie |
| `src/screens/` | Ekrany: logowanie, kod, pierwsze logowanie z kodem QR, ustawienie hasła, ekran roli |
| `vercel.json` | Nagłówki bezpieczeństwa |
| `tests/rls.test.mjs` | Testy reguł dostępu na bazie testowej w pamięci |
| `tests/e2e.mjs` | Testy ekranów w przeglądarce, z atrapą Supabase |
| `../supabase/migrations/` | Tabele, role i reguły dostępu |
| `../supabase/seed.sql` | Dane pilotażu: trzech producentów i trzy produkty |
| `../supabase/config.jsonc` | Ustawienia logowania dla pracy lokalnej, wzór dla projektu w chmurze |

## Praca lokalna

Potrzebny jest Node.js 22 lub nowszy.

```bash
cd app
npm install
cp .env.example .env.local   # wpisz adres projektu i klucz publiczny
npm run dev                  # http://localhost:5173
```

## Testy

```bash
npm run test:rls   # 10 testów reguł dostępu
npm run test:e2e   # 9 scenariuszy w przeglądarce; kończy się wierszem ALL OK albo FAILED
npm test           # oba zestawy
```

- `test:rls` ładuje prawdziwą migrację do bazy testowej (PGlite, Postgres w WebAssembly) i sprawdza, co widzi każda rola z drugim składnikiem i bez niego.
- `test:e2e` buduje aplikację, podaje ją z nagłówkami z `vercel.json` i przechodzi ekrany w Chromium. Supabase zastępuje atrapa odpowiedzi HTTP, więc ten zestaw nie sprawdza prawdziwego serwera logowania.
- Przed pierwszym uruchomieniem `test:e2e`: `npx playwright install chromium`.
- Gdy pobranie Chromium się nie uda, np. sieć blokuje `cdn.playwright.dev`, testy mogą użyć przeglądarki z systemu. W PowerShell: `$env:PW_CHANNEL = "msedge"; npm run test:e2e` (albo `"chrome"`).

## Uruchomienie na Supabase i Vercel

Tych kroków nikt jeszcze nie wykonał. Nazwy pozycji w panelu Supabase podaję za dokumentacją z 2026-12-05; nazwy przycisku zaproszenia nie znalazłem w dokumentacji, więc może się różnić.

### 1. Projekt Supabase

1. Utwórz projekt w regionie Unii Europejskiej. Hasło bazy zapisz w menedżerze haseł.
2. W SQL Editor wykonaj plik `supabase/migrations/20261205125224_logowanie_role_dostep.sql`, a potem `supabase/seed.sql`.
3. Authentication → Sign In / Providers:
   - wyłącz „Allow new users to sign up”;
   - w dostawcy Email włącz potwierdzanie adresu, ustaw minimalną długość hasła 12 i włącz „Require reauthentication when changing password”;
   - nie włączaj „Require current password when changing password”, bo zaproszony użytkownik nie ma jeszcze hasła.
4. Authentication → URL Configuration: w „Site URL” wpisz adres aplikacji na Vercel, a w „Redirect URLs” ten sam adres oraz `http://localhost:5173/**` do pracy lokalnej.
5. TOTP jest włączone domyślnie. Niczego nie zmieniaj w ustawieniach MFA.

### 2. Projekt Vercel

1. Nowy projekt z repozytorium `Ynteres/PartPark`, Root Directory: `app`. Vercel sam rozpozna Vite.
2. Zmienne środowiskowe: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (klucz publiczny z Project Settings → API Keys) i `VITE_ADMIN_CONTACT_EMAIL`.
3. Po wdrożeniu wróć do kroku 1.4 i wpisz adres aplikacji.

### 3. Pierwsze konta

Konto powstaje w dwóch ruchach: zaproszenie w Authentication → Users, potem wiersz w tabeli `profiles`. Bez wiersza w `profiles` konto loguje się, ale widzi tylko informację „Konto bez nadanej roli”.

```sql
-- administrator platformy
insert into public.profiles (user_id, role)
select id, 'administrator' from auth.users where email = 'ADRES';

-- producent (właściciel produktu) dla Producenta D
insert into public.profiles (user_id, role, producer_id)
select u.id, 'producent', p.id
from auth.users u, public.producers p
where u.email = 'ADRES' and p.name = 'Producent D';

-- klient z dostępem do jednego produktu
insert into public.profiles (user_id, role)
select id, 'klient' from auth.users where email = 'ADRES';

insert into public.client_product_access (client_id, product_id)
select u.id, pr.id
from auth.users u, public.products pr
where u.email = 'ADRES' and pr.code = 'HT-50-160';
```

### Ograniczenia planu darmowego Supabase

Sprawdzone w dokumentacji Supabase 2026-12-05:

- Wbudowana poczta wysyła 2 wiadomości na godzinę. Więcej zaproszeń wymaga własnego serwera SMTP.
- Nowe projekty w planie darmowym nie mogą zmieniać szablonów wiadomości bez własnego serwera SMTP. Zaproszenie przychodzi więc po angielsku, z linkiem domyślnym. Aplikacja obsługuje ten link.
- Skaner poczty, który otwiera linki, może zużyć jednorazowy link, zanim kliknie go użytkownik. Po podłączeniu własnego SMTP zmień szablon zaproszenia na `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=invite`: aplikacja potwierdza taki link dopiero po kliknięciu przycisku „Kontynuuj”.
- Ochrona przed hasłami z wycieków oraz limit czasu sesji i bezczynności po stronie serwera są w planie Pro. Bezczynność po 30 minutach pilnuje sama aplikacja.

Do sprawdzenia przy pierwszym uruchomieniu: czy zaproszenie działa przy wyłączonej rejestracji. Dokumentacja tego nie rozstrzyga.
