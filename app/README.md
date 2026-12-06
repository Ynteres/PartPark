# Aplikacja PartPark (MVP)

Zbudowane są dwa kroki aplikacji MVP: logowanie z drugim składnikiem dla trzech ról oraz początek ścieżki klienta, czyli ekrany „Produkt” i „Części” z modelem 3D, kompletem i cenami poglądowymi. Następne są ekrany „Zapytanie” i „Potwierdzenie”, a po nich sBoM Studio.

| Rola | Co widzi po zalogowaniu |
|---|---|
| Klient | Katalog: tylko produkty, do których administrator PartPark nadał mu dostęp. Karta produktu otwiera model serwisowy, na którym klient zaznacza części |
| Producent (właściciel produktu) | sBoM Studio · Repozytorium: produkty swojego producenta |
| Administrator platformy | Stan platformy: liczba kont według ról i wszystkie produkty, bez edycji |

Zakres opisuje [SPEC.md](../SPEC.md) (M1–M4, M12, US1–US4, US11), a wygląd [DESIGN.md](../DESIGN.md).

**Stan na 2026-12-06:** aplikacja działa pod adresem https://partpark-app.vercel.app i jest połączona z projektem Supabase `partpark` we Frankfurcie. Dwa konta przeszły całą ścieżkę na prawdziwej bazie: administrator platformy i klient. Każde: zaproszenie, ustawienie hasła, dodanie aplikacji uwierzytelniającej i ekran roli. Klient widzi w katalogu trzy wskazane mu produkty. Konta producenta jeszcze nie ma, więc ten ekran jest sprawdzony tylko testami.

Ścieżka klienta „Produkt → Części” jest od 2026-12-06 w repozytorium i w bazie, ale **nie ma jej jeszcze na wdrożonej stronie**. Vercel wstrzymał wdrożenia na 24 godziny: plan darmowy pozwala na 100 wdrożeń dziennie, a każdy commit wdraża pięć projektów podłączonych do repozytorium. Strona pokazuje do tego czasu poprzednią wersję: logowanie i katalog bez modelu.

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
| `src/screens/` | Ekrany: logowanie, kod, pierwsze logowanie z kodem QR, ustawienie hasła, ekran roli, ścieżka klienta (`Client.tsx`) |
| `src/lib/catalog.ts` | Katalog i model z bazy, pozycje kompletu, sumy poglądowe |
| `src/viewer/` | Model serwisowy 3D (three.js): obrót, rozsunięcie, wskazywanie części. Przeglądarka pobiera tę część aplikacji dopiero po otwarciu produktu |
| `vercel.json` | Nagłówki bezpieczeństwa |
| `tests/rls.test.mjs` | Testy reguł dostępu na bazie testowej w pamięci |
| `tests/e2e.mjs` | Testy ekranów w przeglądarce, z atrapą Supabase |
| `../supabase/migrations/` | Tabele, role i reguły dostępu |
| `../supabase/seed.sql` | Dane pilotażu: trzech producentów, trzy produkty, 25 części zamiennych z kompletami i cenami poglądowymi oraz kształty modeli. Przeniesione z prototypu w wersji 12, fikcyjne |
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
npm run test:rls   # 17 testów reguł dostępu
npm run test:e2e   # 11 scenariuszy w przeglądarce; kończy się wierszem ALL OK albo FAILED
npm test           # oba zestawy
```

- `test:rls` ładuje prawdziwą migrację do bazy testowej (PGlite, Postgres w WebAssembly) i sprawdza, co widzi każda rola z drugim składnikiem i bez niego.
- `test:e2e` buduje aplikację, podaje ją z nagłówkami z `vercel.json` i przechodzi ekrany w Chromium. Supabase zastępuje atrapa odpowiedzi HTTP, więc ten zestaw nie sprawdza prawdziwego serwera logowania.
- Przed pierwszym uruchomieniem `test:e2e`: `npx playwright install chromium`.
- Gdy pobranie Chromium się nie uda, np. sieć blokuje `cdn.playwright.dev`, testy mogą użyć przeglądarki z systemu. W PowerShell: `$env:PW_CHANNEL = "msedge"; npm run test:e2e` (albo `"chrome"`).

## Uruchomienie na Supabase i Vercel

Kroki 1 i 2 są wykonane (2026-12-06). Zostają tu jako opis, jak odtworzyć środowisko. Krok 3, pierwsze konta, jest przed nami.

### Co jest uruchomione

| | |
|---|---|
| Aplikacja | https://partpark-app.vercel.app. Projekt Vercel `partpark-app` w zespole PartPark, repozytorium `Ynteres/PartPark`, Root Directory `app`, gałąź `main`. Każda zmiana na `main` wdraża się sama |
| Baza | Projekt Supabase `partpark` w organizacji PartPark, region Central EU (Frankfurt, `eu-central-1`), plan darmowy. Adres: `https://kiosykxcfxkxyrtmsouw.supabase.co` |
| Zmienne w Vercel | `VITE_SUPABASE_URL` i `VITE_SUPABASE_PUBLISHABLE_KEY` są ustawione; klucz wpisał właściciel PartPark. `VITE_ADMIN_CONTACT_EMAIL` nie jest ustawiona, więc ekran pokazuje zdanie „Napisz do administratora PartPark” bez adresu |
| Sprawdzone 2026-12-06 | Budowanie na Vercel i nagłówki bezpieczeństwa w odpowiedzi serwera. W bazie: 7 tabel z RLS, 22 reguły dostępu, brak uprawnień dla niezalogowanych, sam odczyt dla zalogowanych. Na wdrożonej stronie: ekran logowania; serwer logowania przyjmuje klucz publiczny i zgłasza wyłączoną rejestrację; zapytanie o tabelę `products` bez logowania kończy się odmową (HTTP 401); w paczce aplikacji jest tylko klucz publiczny. Konto administratora: zaproszenie przy wyłączonej rejestracji, hasło, kod z aplikacji uwierzytelniającej i ekran roli z trzema produktami. Konto klienta: ta sama ścieżka i katalog z trzema wskazanymi produktami |

W organizacji PartPark jest też starszy, pusty projekt Supabase `supabase-aqua-flame` w regionie `us-east-1` (USA), podłączony do projektu Vercel `my-part-park-demo`. Aplikacja z niego nie korzysta.

### 1. Projekt Supabase

1. Utwórz projekt i wskaż **konkretny region w Unii Europejskiej**, np. „Central EU (Frankfurt)”. Ogólny region „Europe” umieścił pierwszy projekt w Londynie, czyli poza UE, i trzeba go było usunąć. Hasło bazy zapisz w menedżerze haseł.
2. W tym samym formularzu, w części „Data access”: zostaw „Enable Data API”, wyłącz „Grant API access to new tables automatically” i włącz „Enable RLS on new tables automatically”. Uprawnienia do tabel nadają wtedy wyłącznie migracje.
3. W SQL Editor wykonaj po kolei pliki z `supabase/migrations/`, a potem `supabase/seed.sql`.
4. Authentication → Sign In / Providers:
   - wyłącz „Allow new users to sign up”, zostaw włączone „Confirm email”;
   - w dostawcy Email ustaw „Minimum password length” na 12 i włącz „Secure password change”;
   - nie włączaj „Require current password when updating”, bo zaproszony użytkownik nie ma jeszcze hasła.
5. Authentication → URL Configuration: w „Site URL” wpisz adres aplikacji na Vercel, a w „Redirect URLs” ten sam adres z końcówką `/**` oraz `http://localhost:5173/**` do pracy lokalnej.
6. TOTP jest włączone domyślnie. Niczego nie zmieniaj w ustawieniach MFA.
7. Na koniec otwórz Advisors → Security Advisor. Po wszystkich migracjach pokazuje 0 błędów i jedno ostrzeżenie: wyłączoną ochronę przed hasłami z wycieków, która jest dostępna dopiero w planie Pro.

Dwa ustawienia zostały na wartościach domyślnych, bo nie sprawdziłem ich wpływu na zaproszenia:

- „Enable magic links and email OTP” (włączone). Aplikacja nie pokazuje logowania linkiem, ale serwer Supabase je przyjmuje. Taki link nie omija kodu z aplikacji uwierzytelniającej: bez niego baza nie zwraca żadnego wiersza.
- „Limit duration of AAL1 sessions” w ustawieniach MFA. Kończy sesję, jeśli użytkownik nie poda kodu w ciągu 15 minut od logowania.

### 2. Projekt Vercel

1. Nowy projekt z repozytorium `Ynteres/PartPark`, Root Directory: `app`, Framework Preset: Vite.
2. Zmienne środowiskowe: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (klucz „Publishable key” z Project Settings → API Keys, nigdy klucz z sekcji „Secret keys”) i, gdy będzie adres kontaktowy, `VITE_ADMIN_CONTACT_EMAIL`.
3. Zmienne trafiają do aplikacji przy budowaniu. Po każdej zmianie zmiennej potrzebne jest nowe wdrożenie.
4. Po wdrożeniu wróć do kroku 1.5 i wpisz adres aplikacji.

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

### Ścieżka klienta: co jest, a czego jeszcze nie ma

- **Jest:** katalog z wersją i datą sBoM, model do obracania i rozsuwania, zaznaczanie części na modelu i na liście, komplet z oznaczeniem „wymagane” albo „zalecane”, ceny z dopiskiem „ok.”, suma szacunkowa netto, zakładki „Model”, „Lista części” i „Zaznaczone” na wąskim oknie.
- **Nie ma:** ekranów „Zapytanie” i „Potwierdzenie”, więc przycisk „Dalej: zapytanie” jest nieaktywny. Wysyłka e-mailem dojdzie osobno.
- **Inaczej niż w prototypie:** część schowaną w środku modelu, np. wirnik pompy, widać dopiero po kliknięciu „Rozsuń części”. Aplikacja nie rozsuwa modelu sama.
- **Zabezpieczenie danych:** części, komplety, ceny i kształty modeli są w bazie, a nie w kodzie strony. Klient pobiera je tylko dla produktów, które mu wskazano i które mają opublikowaną wersję sBoM. Sprawdzone na prawdziwej bazie 2026-12-06: klient po podaniu kodu widzi swoje dane, a z samym hasłem, bez kodu, nie dostaje żadnego wiersza.

### Ograniczenia planu darmowego Supabase

Sprawdzone w dokumentacji Supabase 2026-12-05:

- Wbudowana poczta wysyła 2 wiadomości na godzinę. Więcej zaproszeń wymaga własnego serwera SMTP.
- Nowe projekty w planie darmowym nie mogą zmieniać szablonów wiadomości bez własnego serwera SMTP. Zaproszenie przychodzi więc po angielsku, z linkiem domyślnym. Aplikacja obsługuje ten link.
- Skaner poczty, który otwiera linki, może zużyć jednorazowy link, zanim kliknie go użytkownik. Po podłączeniu własnego SMTP zmień szablon zaproszenia na `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=invite`: aplikacja potwierdza taki link dopiero po kliknięciu przycisku „Kontynuuj”.
- Ochrona przed hasłami z wycieków oraz limit czasu sesji i bezczynności po stronie serwera są w planie Pro. Bezczynność po 30 minutach pilnuje sama aplikacja.

Sprawdzone 2026-12-06 przy pierwszym koncie: zaproszenie działa przy wyłączonej rejestracji.

Gdy dojdą funkcje po stronie serwera (wysyłka zapytania), migracja musi nadać uprawnienia do tabel także roli `service_role`. Przy wyłączonym „Grant API access to new tables automatically” ta rola nie dostaje ich sama.
