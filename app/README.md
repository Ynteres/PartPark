# Aplikacja PartPark (MVP)

Zbudowane są cztery kroki aplikacji MVP: logowanie z drugim składnikiem dla trzech ról, początek ścieżki klienta, czyli ekrany „Produkt” i „Części” z modelem 3D, kompletem i cenami poglądowymi, panel administratora „Konta i role” oraz sBoM Studio producenta: Repozytorium, Przegląd i Publikacja. Następne są ekrany klienta „Zapytanie” i „Potwierdzenie”, a w sBoM Studio „Cennik” i import pliku STEP.

| Rola | Co widzi po zalogowaniu |
|---|---|
| Klient | Katalog: wszystkie produkty z opublikowaną wersją sBoM, od każdego producenta. Karta produktu otwiera model serwisowy, na którym klient zaznacza części |
| Producent (właściciel produktu) | sBoM Studio: repozytorium swoich modeli, przegląd części (nazwa, indeks, cena poglądowa, komplet, zatwierdzenie jako część zamienna) i publikacja wersji sBoM. Produktów, części, cen i kont innych producentów nie widzi i nie zmieni |
| Administrator platformy | Administracja platformy: lista kont z nadawaniem ról Klient i Producent, liczba kont według ról i wszystkie produkty |
| Konto bez roli | Informację „Konto bez nadanej roli” i żadnych danych |

Zakres opisuje [SPEC.md](../SPEC.md) (M1–M4, M12, US1–US4, US11), a wygląd [DESIGN.md](../DESIGN.md), sekcje 6.14 i 6.15.

**Stan na 2026-12-06:** aplikacja działa pod adresem https://partpark-app.vercel.app i jest połączona z projektem Supabase `partpark` we Frankfurcie. Dwa konta przeszły całą ścieżkę na prawdziwej bazie: administrator platformy i klient. Każde: zaproszenie, ustawienie hasła, dodanie aplikacji uwierzytelniającej i ekran roli. Klient widzi w katalogu trzy opublikowane produkty. Konta producenta jeszcze nie ma, więc ten ekran jest sprawdzony tylko testami.

Ścieżka klienta „Produkt → Części” i panel „Konta i role” są od 2026-12-06 w repozytorium i w bazie, ale **nie ma ich jeszcze na wdrożonej stronie**. Vercel wstrzymał wdrożenia na 24 godziny: plan darmowy pozwala na 100 wdrożeń dziennie, a każdy commit wdrażał pięć projektów podłączonych do repozytorium (od 2026-12-06 dwa). Strona pokazuje do tego czasu poprzednią wersję: logowanie, katalog bez modelu i ekran administratora bez listy kont.

## Jak to jest zabezpieczone

- **Hasło i kod.** Logowanie e-mailem i hasłem, potem kod z aplikacji uwierzytelniającej (TOTP). Przy pierwszym logowaniu konto musi dodać aplikację uwierzytelniającą.
- **Baza pilnuje dostępu, nie ekran.** Każda tabela ma włączone RLS. Polityka restrykcyjna wymaga poziomu `aal2`, więc bez kodu z aplikacji baza nie zwraca żadnego wiersza. Zalogowany użytkownik ma tylko odczyt, z trzema wyjątkami: administrator może zmienić rolę i producenta w profilu innego konta, a producent może zapisać wersję roboczą sBoM swojego produktu i dopisać indeks serwisowy swojego producenta.
- **Do katalogu klientów prowadzi jedna droga: publikacja.** Aplikacja nie ma prawa zapisu do części, kompletów ani produktów. Zmiany producenta leżą w wersji roboczej, której klient nie widzi. Funkcja `publish_sbom` przenosi je do katalogu, podnosi numer wersji i sama sprawdza, czy wywołuje ją producent tego produktu z drugim składnikiem. Część zamienna bez indeksu albo bez ceny zatrzymuje publikację w bazie, nie tylko na ekranie.
- **Rola jest w tabeli `profiles`**, a nie w metadanych użytkownika, które użytkownik mógłby zmienić. Klient widzi wszystkie opublikowane produkty, producent tylko dane swojego producenta, administrator wszystko. Konto bez roli nie widzi niczego poza własnym profilem.
- **Role nadaje administrator, a granic pilnuje baza.** Reguła dostępu pozwala administratorowi z drugim składnikiem ustawić innemu kontu rolę Klient, Producent albo brak roli. Nie pozwala nadać ani zdjąć roli administratora, zmienić własnego konta ani zmienić w profilu czegokolwiek poza rolą i producentem. Baza zapisuje, kto i kiedy ostatnio zmienił rolę.
- **Nie ma rejestracji ani samodzielnego resetu hasła.** Konta zakłada administrator PartPark zaproszeniem w panelu Supabase. Każde nowe konto dostaje od razu profil bez roli. Nowy użytkownik dostaje jednorazowy link i sam ustawia hasło (co najmniej 12 znaków). Hasło nigdy nie idzie pocztą.
- **Ekran nie zdradza, czy konto istnieje.** Zły e-mail i złe hasło dają ten sam komunikat.
- **Sesja żyje w jednej karcie** (`sessionStorage`) i znika po jej zamknięciu. Po 30 minutach bezczynności aplikacja wylogowuje.
- **Nagłówki z `vercel.json`:** Content-Security-Policy bez skryptów i stylów spoza własnej domeny, HSTS, zakaz osadzania w ramce, brak nagłówka Referer.
- **W przeglądarce jest tylko klucz publiczny** (`sb_publishable_…`). Klucza `secret` aplikacja nie używa.

## Pliki

| Plik | Co zawiera |
|---|---|
| `src/lib/supabase.ts` | Klient Supabase i odczyt linku z e-maila |
| `src/lib/auth.ts` | Kolejność ekranów, komunikaty, potwierdzenie kodu, wylogowanie |
| `src/screens/` | Ekrany: logowanie, kod, pierwsze logowanie z kodem QR, ustawienie hasła, ekran roli, ścieżka klienta (`Client.tsx`), panel administratora (`Admin.tsx`), sBoM Studio (`Studio.tsx`) |
| `src/lib/studio.ts` | sBoM Studio: repozytorium, wersja robocza, blokady publikacji, opis zmian |
| `src/lib/catalog.ts` | Katalog i model z bazy, pozycje kompletu, sumy poglądowe |
| `src/viewer/` | Model serwisowy 3D (three.js): obrót, rozsunięcie, wskazywanie części. Przeglądarka pobiera tę część aplikacji dopiero po otwarciu produktu |
| `vercel.json` | Nagłówki bezpieczeństwa |
| `tests/rls.test.mjs` | Testy reguł dostępu na bazie testowej w pamięci |
| `tests/e2e.mjs` | Testy ekranów w przeglądarce, z atrapą Supabase |
| `../supabase/migrations/` | Tabele, role i reguły dostępu |
| `../supabase/seed.sql` | Dane pilotażu: trzech producentów, trzy produkty, 25 części zamiennych z kompletami i cenami poglądowymi oraz kształty modeli. Przeniesione z prototypu w wersji 12, fikcyjne |
| `../supabase/seed-rowery.sql` | Dane przykładowe „Rowery”: Producent E i cztery produkty (rower górski, szosowy, turystyczny, dziecięcy), razem 77 elementów modeli, 66 części zamiennych, 111 pozycji kompletów, 32 indeksy serwisowe i 66 instrukcji wymiany. Fikcyjne. Wykonuje się po `seed.sql` |
| `tests/seed-rowery.test.mjs` | Testy danych rowerów i tabeli instrukcji |
| `tests/studio.test.mjs` | Testy sBoM Studio w bazie: wersja robocza, publikacja, dopisywanie indeksów |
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
npm run test:rls   # 39 testów: 23 reguł dostępu, 7 danych rowerów z instrukcjami, 9 sBoM Studio
npm run test:e2e   # 15 scenariuszy w przeglądarce; kończy się wierszem ALL OK albo FAILED
npm test           # oba zestawy
```

- `test:rls` ładuje prawdziwe migracje do bazy testowej (PGlite, Postgres w WebAssembly) i sprawdza, co widzi każda rola z drugim składnikiem i bez niego. Osobne testy pytają jako jeden producent o dane drugiego po identyfikatorach oraz próbują zmienić rolę z każdego konta: udaje się to tylko administratorowi i tylko w dozwolonym zakresie.
- `test:e2e` buduje aplikację, podaje ją z nagłówkami z `vercel.json` i przechodzi ekrany w Chromium. Supabase zastępuje atrapa odpowiedzi HTTP, więc ten zestaw nie sprawdza prawdziwego serwera logowania.
- Przed pierwszym uruchomieniem `test:e2e`: `npx playwright install chromium`.
- Gdy pobranie Chromium się nie uda, np. sieć blokuje `cdn.playwright.dev`, testy mogą użyć przeglądarki z systemu. W PowerShell: `$env:PW_CHANNEL = "msedge"; npm run test:e2e` (albo `"chrome"`).

## Uruchomienie na Supabase i Vercel

Kroki 1 i 2 są wykonane (2026-12-06). Zostają tu jako opis, jak odtworzyć środowisko. Krok 3 opisuje zakładanie kont; dwa pierwsze już działają.

### Co jest uruchomione

| | |
|---|---|
| Aplikacja | https://partpark-app.vercel.app. Projekt Vercel `partpark-app` w zespole PartPark, repozytorium `Ynteres/PartPark`, Root Directory `app`, gałąź `main`. Każda zmiana na `main` wdraża się sama |
| Baza | Projekt Supabase `partpark` w organizacji PartPark, region Central EU (Frankfurt, `eu-central-1`), plan darmowy. Adres: `https://kiosykxcfxkxyrtmsouw.supabase.co` |
| Zmienne w Vercel | `VITE_SUPABASE_URL` i `VITE_SUPABASE_PUBLISHABLE_KEY` są ustawione; klucz wpisał właściciel PartPark. `VITE_ADMIN_CONTACT_EMAIL` nie jest ustawiona, więc ekran pokazuje zdanie „Napisz do administratora PartPark” bez adresu |
| Sprawdzone 2026-12-06 | Budowanie na Vercel i nagłówki bezpieczeństwa w odpowiedzi serwera. W bazie: 9 tabel z RLS, 28 reguł dostępu, brak uprawnień dla niezalogowanych; zalogowani mają odczyt oraz zmianę dwóch kolumn profilu (rola, producent), którą reguła dostępu dopuszcza tylko administratorowi. Na wdrożonej stronie: ekran logowania; serwer logowania przyjmuje klucz publiczny i zgłasza wyłączoną rejestrację; zapytanie o tabelę `products` bez logowania kończy się odmową (HTTP 401); w paczce aplikacji jest tylko klucz publiczny. Konto administratora: zaproszenie przy wyłączonej rejestracji, hasło, kod z aplikacji uwierzytelniającej i ekran roli z trzema produktami. Konto klienta: ta sama ścieżka i katalog z trzema produktami. Po migracji panelu administratora, zapytaniem w panelu Supabase w imieniu obu kont: klient z kodem widzi 3 produkty, 3 producentów, 32 elementy modeli i 48 pozycji kompletów, bez kodu nic, i nie zmieni żadnej roli; administrator zapisuje rolę Klient innemu kontu, nie zmieni własnej roli, a nadanie roli administratora baza odrzuca |

W organizacji PartPark jest też starszy, pusty projekt Supabase `supabase-aqua-flame` w regionie `us-east-1` (USA), podłączony do projektu Vercel `my-part-park-demo`. Aplikacja z niego nie korzysta.

### 1. Projekt Supabase

1. Utwórz projekt i wskaż **konkretny region w Unii Europejskiej**, np. „Central EU (Frankfurt)”. Ogólny region „Europe” umieścił pierwszy projekt w Londynie, czyli poza UE, i trzeba go było usunąć. Hasło bazy zapisz w menedżerze haseł.
2. W tym samym formularzu, w części „Data access”: zostaw „Enable Data API”, wyłącz „Grant API access to new tables automatically” i włącz „Enable RLS on new tables automatically”. Uprawnienia do tabel nadają wtedy wyłącznie migracje.
3. W SQL Editor wykonaj po kolei pliki z `supabase/migrations/`, potem `supabase/seed.sql`, a na koniec `supabase/seed-rowery.sql`.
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

### 3. Konta i role

Konto powstaje w dwóch ruchach.

1. **Zaproszenie** w panelu Supabase: Authentication → Users → „Invite user”. Baza od razu zakłada kontu profil bez roli (wyzwalacz na `auth.users`). Takie konto loguje się, ale widzi tylko informację „Konto bez nadanej roli”.
2. **Rola.** Klient albo Producent: administrator PartPark nadaje ją w aplikacji, na ekranie „Administracja platformy”, w części „Konta i role”. Przy roli Producent wybiera producenta z listy.

Rolę administratora platformy nadaje się tylko zapytaniem w SQL Editor, bo aplikacja celowo tego nie umożliwia. Tak samo dodaje się na razie nowego producenta:

```sql
-- administrator platformy
update public.profiles set role = 'administrator'
where user_id = (select id from auth.users where email = 'ADRES');

-- nowy producent na liście wyboru w panelu
insert into public.producers (name) values ('NAZWA');
```

### Panel administratora: co jest, a czego jeszcze nie ma

- **Jest:** lista kont z adresem e-mail i obecną rolą, nadanie roli Klient albo Producent (z wyborem producenta), zdjęcie roli, kafle z liczbą kont według ról, lista wszystkich produktów. Zmiana działa od następnego zapytania tego konta, bez ponownego logowania.
- **Nie ma:** zapraszania kont, dodawania producentów, nadawania roli administratora, domyślnych danych firmy klienta, resetu hasła i aplikacji uwierzytelniającej. Te czynności zostają w panelu Supabase. Zaproszenie wymaga klucza serwisowego, którego przeglądarka nie może dostać, więc dojdzie razem z funkcją po stronie serwera.
- **Zostało w bazie:** tabela `client_product_access` z czasu, gdy klient widział tylko wskazane produkty. Żadna reguła z niej nie korzysta.

### sBoM Studio: co jest, a czego jeszcze nie ma

- **Jest (2026-12-06):** repozytorium modeli producenta z wersją i stanem (opublikowany, zmiany robocze, szkic); przegląd z modelem 3D i listą wszystkich elementów; edytor elementu: nazwa, indeks serwisowy, cena poglądowa, „Zatwierdź jako część zamienną”, „Wyłącz z części zamiennych”, komplet z elementów modelu i indeksów serwisowych, „Dodaj indeks ręcznie”; publikacja z liczbą części, listą zmian i blokadą, gdy części zamiennej brakuje indeksu albo ceny.
- **Wersja robocza:** tabela `sbom_drafts`, jedna na produkt, zapisuje się sama chwilę po zmianie. Klient jej nie widzi.
- **Nie ma:** dodawania nowego produktu i importu pliku STEP, ekranu „Cennik”, propozycji automatu, importu PNG, „Zobacz jako klient”. Krok „Cennik” jest na pasku nieaktywny.
- **Inaczej niż we wzorze z `DESIGN.md` 6.12:** model nie koloruje elementów według stanu (zielony, bursztynowy), lista nie ma filtrów, a kafle publikacji pokazują części zamienne, elementy modelu i zmienione elementy.
- **Sprawdzone:** testami w bazie testowej i w przeglądarce testowej na atrapie. **Nie sprawdzone na prawdziwej bazie kontem producenta**, bo takiego konta jeszcze nie ma. Na prawdziwej bazie sprawdziłem tylko, że klient i administrator nie widzą wersji roboczych i nie opublikują niczego.

### Dane przykładowe „Rowery” i instrukcje wymiany

- **Co jest w bazie (2026-12-06):** Producent E z czterema opublikowanymi produktami: rower górski RG 290, szosowy RS 280, turystyczny RT 281 i dziecięcy RD 200. Każdy ma model 3D złożony z prostych brył, części zamienne z indeksem i ceną poglądową, komplety (np. łańcuch: spinka wymagana, smar i kaseta zalecane) oraz instrukcję wymiany dla każdej części zamiennej: czas, narzędzia, momenty dokręcenia, kroki i ostrzeżenie.
- **Skąd dane:** są fikcyjne. Producent jest rolą, a modele, indeksy i ceny nie odwzorowują żadnego prawdziwego roweru ani sklepu.
- **Instrukcje:** tabela `part_instructions`. Widzi je ten, kto widzi część: klient dla opublikowanych produktów, producent tylko dla swoich. **Aplikacja nie ma jeszcze ekranu „Instrukcje”** (SPEC, N9), więc instrukcji nie widać na stronie.
- **Model:** viewer dostał czwartą bryłę, pierścień (`tor`), z której są opony i obręcze.
- **Sprawdzone na prawdziwej bazie** zapytaniem w imieniu konta klienta: z kodem widzi 7 produktów, 109 elementów modeli i 66 instrukcji, bez kodu nic.

### Ścieżka klienta: co jest, a czego jeszcze nie ma

- **Jest:** katalog z wersją i datą sBoM, model do obracania i rozsuwania, zaznaczanie części na modelu i na liście, komplet z oznaczeniem „wymagane” albo „zalecane”, ceny z dopiskiem „ok.”, suma szacunkowa netto, zakładki „Model”, „Lista części” i „Zaznaczone” na wąskim oknie.
- **Nie ma:** ekranów „Zapytanie” i „Potwierdzenie”, więc przycisk „Dalej: zapytanie” jest nieaktywny. Wysyłka e-mailem dojdzie osobno.
- **Inaczej niż w prototypie:** część schowaną w środku modelu, np. wirnik pompy, widać dopiero po kliknięciu „Rozsuń części”. Aplikacja nie rozsuwa modelu sama.
- **Zabezpieczenie danych:** części, komplety, ceny i kształty modeli są w bazie, a nie w kodzie strony. Klient pobiera je tylko dla produktów z opublikowaną wersją sBoM, a producent tylko dla swoich. Sprawdzone na prawdziwej bazie 2026-12-06: klient po podaniu kodu widzi swoje dane, a z samym hasłem, bez kodu, nie dostaje żadnego wiersza.

### Ograniczenia planu darmowego Supabase

Sprawdzone w dokumentacji Supabase 2026-12-05:

- Wbudowana poczta wysyła 2 wiadomości na godzinę. Więcej zaproszeń wymaga własnego serwera SMTP.
- Nowe projekty w planie darmowym nie mogą zmieniać szablonów wiadomości bez własnego serwera SMTP. Zaproszenie przychodzi więc po angielsku, z linkiem domyślnym. Aplikacja obsługuje ten link.
- Skaner poczty, który otwiera linki, może zużyć jednorazowy link, zanim kliknie go użytkownik. Po podłączeniu własnego SMTP zmień szablon zaproszenia na `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=invite`: aplikacja potwierdza taki link dopiero po kliknięciu przycisku „Kontynuuj”.
- Ochrona przed hasłami z wycieków oraz limit czasu sesji i bezczynności po stronie serwera są w planie Pro. Bezczynność po 30 minutach pilnuje sama aplikacja.

Sprawdzone 2026-12-06 przy pierwszym koncie: zaproszenie działa przy wyłączonej rejestracji.

Gdy dojdą funkcje po stronie serwera (wysyłka zapytania), migracja musi nadać uprawnienia do tabel także roli `service_role`. Przy wyłączonym „Grant API access to new tables automatically” ta rola nie dostaje ich sama.
