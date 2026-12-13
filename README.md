# PartPark

PartPark to aplikacja dla serwisantów i pracowników utrzymania ruchu: wskazują uszkodzoną część na modelu 3D produktu, widzą dobrany komplet z cenami poglądowymi i wysyłają producentowi zapytanie ofertowe.

Ten plik jest napisany dla osoby, która przejmuje aplikację bez kontaktu z jej autorem. Trzy pierwsze sekcje mówią, jak ją uruchomić, co zostało sprawdzone i kto co zrobił. Decyzje z uzasadnieniem są w [docs/otwarte-kwestie.md](./docs/otwarte-kwestie.md), a zakres w [SPEC.md](./SPEC.md).

| | |
|---|---|
| Aplikacja | https://partpark-app.vercel.app (logowanie hasłem i kodem z aplikacji uwierzytelniającej; konta zaprasza administrator PartPark) |
| Prototyp | https://partpark-prototype.vercel.app/partpark-prototyp.html (bez logowania, dane fikcyjne) |
| Stan na 2026-12-13 | Aplikacja MVP z trzema panelami: Klienta, Producenta i Administratora, wdrożona na Vercel i Supabase. Specyfikacja w wersji 1.17, prototyp w wersji 12 |
| Charakter | Projekt szkoleniowy kursu AIDEAS Vibe Coding. Wszystkie dane są fikcyjne |
| Czego jeszcze nie ma | Klucza usługi pocztowej `RESEND_API_KEY` w Supabase: wysyłka e-mailem jest wyłączona, przycisk „Wyślij” jest nieaktywny, a klient pobiera pliki zapytania i wysyła je sam. Własnej domeny nadawcy, ekranu „Instrukcje” i zapraszania kont z aplikacji |

## Jak uruchomić

### W skrócie

| | |
|---|---|
| Wariant budowania | **Vite 8** z React 19 i TypeScript. Aplikacja jednostronicowa (SPA), bez własnego serwera aplikacyjnego: dane, logowanie i wysyłkę obsługuje Supabase. Kod w katalogu `app/` |
| Node.js | **22 lub nowszy** (`"engines": { "node": ">=22" }` w `app/package.json`). Testy przechodziły na Node.js 22.23. Vercel buduje na Node.js 26.x (ustawienie projektu) |
| Port lokalnie | **5173** dla `npm run dev` (domyślny port Vite, bez zmian w konfiguracji); **4173** dla `npm run preview` (podgląd zbudowanej wersji) |
| Budowanie | `npm run build`, czyli `tsc -b && vite build`; wynik w `app/dist/` |
| Hosting | Vercel, projekt z katalogiem głównym `app`; nagłówki bezpieczeństwa są w `app/vercel.json` |
| Zaplecze | Supabase: PostgreSQL z regułami dostępu, logowanie z kodem TOTP, funkcja Edge `wyslij-zapytanie` (Deno) |
| Poczta | Resend, wywoływany wyłącznie przez funkcję `wyslij-zapytanie` |

### Zmienne środowiskowe

Wartości nie ma w repozytorium. Zmienne `VITE_…` Vite wkleja do paczki strony przy budowaniu, więc po ich zmianie w Vercel trzeba wdrożyć stronę ponownie. Wszystkie trzy są publiczne z założenia: trafiają do przeglądarki.

| Nazwa | Gdzie się ją ustawia | Co to jest |
|---|---|---|
| `VITE_SUPABASE_URL` | `app/.env.local` lokalnie; Vercel → Settings → Environment Variables | Adres projektu Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | jak wyżej | Klucz „Publishable key” z Supabase (Project Settings → API Keys). Nigdy klucz z sekcji „Secret keys”. Uwaga: w Vercel jest ustawiony tylko dla środowiska Production, więc wdrożenia Preview go nie mają |
| `VITE_ADMIN_CONTACT_EMAIL` | jak wyżej (w Vercel: Production i Preview) | Adres, który ekran logowania podaje osobom, które straciły dostęp |
| `RESEND_API_KEY` | Supabase → Edge Functions → Secrets | Klucz API usługi Resend z uprawnieniem „Sending access”. Na 2026-12-13 nie jest ustawiony. Funkcja widzi nowy sekret od razu, bez ponownego wdrożenia |
| `RFQ_FROM` | Supabase → Edge Functions → Secrets (opcjonalny) | Nadawca wiadomości po weryfikacji własnej domeny w Resend, np. w postaci `PartPark <adres@domena>`. Bez niego nadawcą jest adres testowy usługi |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_ANON_KEY` | ustawia sam Supabase | Funkcja `wyslij-zapytanie` czyta je, żeby wołać bazę tokenem klienta. Nic nie trzeba robić |

Tylko dla testów, opcjonalnie: `E2E_ONLY` (jeden scenariusz po fragmencie nazwy), `SHOTS` (katalog na zrzuty ekranu), `COLOR_SCHEME` (`dark` dla ciemnego motywu), `PW_CHANNEL` (przeglądarka z systemu zamiast pobranego Chromium), `PDF_DUMP` (zapis pliku PDF z testu). `VITE_E2E` ustawia skrypt testów sam.

### Lokalnie

```bash
cd app
npm ci                            # zależności z package-lock.json
cp .env.example .env.local        # wpisz wartości trzech zmiennych VITE_…
npm run dev                       # http://localhost:5173
npm run build && npm run preview  # zbudowana wersja na http://localhost:4173
```

Do logowania lokalnie potrzebne jest konto w projekcie Supabase (zaproszenie, patrz niżej) i adres `http://localhost:5173/**` na liście „Redirect URLs” w Supabase.

Testy nie potrzebują Supabase ani internetu (poza jednorazowym pobraniem Chromium):

```bash
npx playwright install chromium   # raz, przed pierwszym uruchomieniem testów ekranów
npm test                          # 71 testów bazy (PGlite) i 26 scenariuszy ekranów (Playwright)
npm run lint                      # oxlint
```

Testy bazy ładują wszystkie migracje z `supabase/migrations/` do bazy PostgreSQL w pamięci. Testy ekranów budują aplikację, podają ją z nagłówkami z `app/vercel.json` i zastępują Supabase atrapą. Program `pdftotext` (pakiet poppler) jest opcjonalny: bez niego jeden test treści pliku PDF jest pomijany.

### Ustawienia w Supabase (poza repozytorium)

Obecny projekt: `partpark` w organizacji PartPark (zarządzanej przez Vercel Marketplace), region Central EU (Frankfurt, `eu-central-1`), plan Free. Dla nowego projektu albo do sprawdzenia obecnego:

1. **Region:** wybierz konkretny region w UE, np. „Central EU (Frankfurt)”. Ogólny wybór „Europe” umieścił kiedyś projekt w Londynie.
2. **Data access przy zakładaniu projektu:** „Enable Data API” włączone, „Grant API access to new tables automatically” **wyłączone**, „Enable RLS on new tables automatically” włączone. Uprawnienia do tabel nadają wyłącznie migracje.
3. **SQL Editor:** wykonaj po kolei wszystkie pliki z `supabase/migrations/` (14 plików, w kolejności nazw), potem `supabase/seed.sql`, `supabase/seed-rowery.sql` i `supabase/seed-miniatury.sql`. Przy ostatnim panel ostrzega o „UPDATE without a WHERE clause”; to fałszywy alarm, bo każdy wiersz ma `where code = …`. Migracje wykonywano ręcznie w SQL Editor, więc historia migracji Supabase CLI ich nie zna: przed użyciem `supabase db push` trzeba ją uzgodnić.
4. **Authentication → Sign In / Providers:** „Allow new users to sign up” wyłączone; „Confirm email” włączone; w dostawcy Email „Minimum password length” 12 i „Secure password change” włączone; „Require current password when updating” wyłączone (zaproszony użytkownik nie ma jeszcze hasła).
5. **Authentication → URL Configuration:** „Site URL” to adres aplikacji na Vercel; „Redirect URLs” to ten adres z końcówką `/**` oraz `http://localhost:5173/**`.
6. **MFA:** TOTP jest włączone domyślnie; niczego nie zmieniaj. Na wartościach domyślnych zostały też „Enable magic links and email OTP” i „Limit duration of AAL1 sessions” (patrz „Czego nie sprawdzono”).
7. **Klucze JWT:** projekt podpisuje tokeny kluczem ECC (P-256), dlatego w funkcji niżej przełącznik starych tokenów jest wyłączony.
8. **Edge Functions:** funkcja `wyslij-zapytanie` z pliku `supabase/functions/wyslij-zapytanie/index.ts`, wdrożona w panelu (Edge Functions → wyslij-zapytanie → Code → „Deploy updates”). W Settings funkcji „Verify JWT with legacy secret” jest **wyłączone**; dostępu pilnuje baza, bo funkcja woła ją tokenem klienta. Funkcja nie wdraża się z GitHuba: po każdej zmianie pliku trzeba ją wdrożyć ręcznie.
9. **Edge Functions → Secrets:** `RESEND_API_KEY`, opcjonalnie `RFQ_FROM` (tabela wyżej).
10. **Konta:** Authentication → Users → „Invite user”. Nowe konto dostaje profil bez roli; role Klient i Producent nadaje administrator w aplikacji. Rolę administratora i nowego producenta dodaje się zapytaniem SQL (gotowe zapytania w [app/README.md](./app/README.md), część „Konta i role”). Wbudowana poczta Supabase wysyła najwyżej 2 wiadomości na godzinę, a szablony zaproszeń są po angielsku (plan Free).
11. **Advisors → Security Advisor:** po wszystkich migracjach 0 błędów i jedno ostrzeżenie: ochrona przed hasłami z wycieków, dostępna dopiero w planie Pro.

W bazie są dwa konta: administrator platformy, który ma też role Klient i Producent (Producent E), oraz konto producenta (Producent D). Ich dane logowania nie są w repozytorium; nowa osoba potrzebuje zaproszenia od kogoś z dostępem do projektu Supabase.

### Ustawienia w Vercel (poza repozytorium)

- Projekt `partpark-app` w zespole PartPark, połączony z repozytorium GitHub `Ynteres/PartPark`, gałąź produkcyjna `main`. Każdy commit na `main` wdraża się sam, także zmiana samych dokumentów.
- Root Directory: `app`. Framework Preset: Vite. Build Command, Output Directory (`dist`) i Install Command: domyślne dla Vite.
- Node.js Version: 26.x.
- Environment Variables: trzy zmienne `VITE_…` z tabeli wyżej.
- Deployment Protection: Vercel Authentication w trybie Standard. Adresy pojedynczych wdrożeń i wdrożenia Preview wymagają logowania do Vercel; domena produkcyjna `partpark-app.vercel.app` jest publiczna.
- Domena: tylko `partpark-app.vercel.app`, bez własnej. Po zmianie adresu zmień też „Site URL” i „Redirect URLs” w Supabase.
- `app/vercel.json` pozwala stronie łączyć się tylko z `*.supabase.co`. Własna domena Supabase wymaga zmiany `connect-src` w Content-Security-Policy.
- Z tym samym repozytorium jest połączony drugi projekt, `partpark-prototype`, który podaje prototyp. Każdy commit wdraża więc dwa projekty.
- Plan Hobby pozwala na 100 wdrożeń dziennie. 2026-12-06 limit się wyczerpał, bo do repozytorium było wtedy podłączonych pięć projektów; trzy zbędne zostały odłączone i usunięte.

### Wysyłka e-mailem (Resend, poza repozytorium)

1. Konto Resend na adres skrzynki platformy part.park@proton.me (bez własnej domeny Resend wysyła tylko na adres właściciela konta).
2. Resend → API Keys → „Create API Key”, uprawnienie „Sending access”.
3. Klucz jako sekret `RESEND_API_KEY` w Supabase (Edge Functions → Secrets). Strony nie trzeba wdrażać ponownie: po zalogowaniu przycisk „Wyślij” staje się aktywny.
4. Żeby wysyłać do prawdziwych biur obsługi klienta: Resend → Domains → „Add Domain”, rekordy DNS, weryfikacja, potem sekret `RFQ_FROM` z adresem w tej domenie.

### Dostępy

Konto GitHub `Ynteres`, zespół Vercel PartPark, organizacja Supabase PartPark, skrzynka part.park@proton.me i ewentualne konto Resend należą do właściciela PartPark. Repozytorium jest publiczne, ale wdrożenie wymaga dostępu do tych kont: przekazanie ich jest poza repozytorium.

## Co sprawdzono, a czego nie

Pełna lista założeń z numerami S1–S23 jest w [docs/otwarte-kwestie.md](./docs/otwarte-kwestie.md), część 5.

### Sprawdzone

- **Testy automatyczne:** 71 testów bazy i 26 scenariuszy ekranów, `tsc -b` i oxlint (bez błędów, dwa ostrzeżenia). Ostatnie pełne uruchomienie na świeżej kopii z GitHuba: noc z 8 na 9 grudnia 2026; kod aplikacji od tego czasu się nie zmienił.
  - Testy bazy sprawdzają, co widzi i może zmienić każda rola z drugim składnikiem i bez niego, izolację producentów (pytania o cudze dane po identyfikatorach) oraz funkcje publikacji, cen, importu, zapytań, wysyłki, statusów i miniatur.
  - Testy ekranów przechodzą trzy panele na oknach komputera i telefonu, pobierają pliki ZIP, PDF i XML i sprawdzają ich treść, wczytują prawdziwy plik STEP przy nagłówkach z `vercel.json`.
- **Prawdziwa baza:** każda migracja była wykonana dopiero po sprawdzeniu sumy SHA-256 pliku z GitHuba. Po każdej agent sprawdzał zapytaniami w imieniu kont (podstawiony token, wszystkie zapisy wycofane), co widzą i co mogą zmienić klient, producent, administrator, konto bez roli i konto bez drugiego składnika. Security Advisor: 0 błędów.
- **Logowanie na prawdziwym projekcie:** 2026-12-06 dwa konta (administrator i klient) przeszły zaproszenie, ustawienie hasła, dodanie aplikacji uwierzytelniającej i ekran swojej roli.
- **Wdrożona strona bez logowania:** ekran logowania, siedem nagłówków bezpieczeństwa i Content-Security-Policy bez `'unsafe-eval'`, teksty licencji pod `/licenses/`, utworzenie pliku PDF na stronie, odczyt pliku STEP przez konwerter, obecność nowych ekranów w paczce. 2026-12-13: domena produkcyjna odpowiada bez ciasteczek Vercel (kod 200), więc jest publiczna.
- **Wdrożona strona po zalogowaniu:** tylko ręcznie przez właściciela; jego zrzut z 2026-12-08 pokazuje listę „Moje zapytania” ze statusem od producenta.
- **Funkcja wysyłki:** próba w Node.js na atrapie bazy i usługi pocztowej; na prawdziwym projekcie odpowiada, że wysyłka nie jest włączona.

### Niesprawdzone

- **Prawdziwa wysyłka e-mailem:** brak klucza `RESEND_API_KEY`. Niepotwierdzone są też tryb testowy Resend, doręczalność wiadomości i pole „Odpowiedz do” z dwoma adresami.
- **Ekrany po zalogowaniu na wdrożonej stronie, sprawdzane przez agenta:** agent nie wpisuje haseł ani kodów, więc te ekrany sprawdzał tylko na atrapie i zapytaniami w bazie.
- **Pliki STEP producenta do 20 MB:** czas i pamięć konwersji w przeglądarce oraz limit wielkości jednego żądania do bazy przy dużym imporcie. Sprawdzony był tylko plik testowy (8 elementów, 91 KB).
- **Prawdziwy telefon i czytnik ekranu:** były tylko okna o rozmiarze telefonu w przeglądarce testowej.
- **Obciążenie i plan Supabase:** czy plan Free wystarczy dla ok. 500 kont i ok. 100 użytkowników dziennie.
- **Wdrożenia Preview na Vercel:** nie mają klucza publicznego Supabase; ich działania nie sprawdzano.
- **Ustawienia zostawione domyślnie:** „Enable magic links and email OTP” i „Limit duration of AAL1 sessions” w Supabase.
- **Kopia zapasowa i odtworzenie bazy:** nie sprawdzano.
- **Kwestie prawne** (wymagają prawnika, a nie testu): czy napis „Wygenerowano przy pomocy AI” spełnia wymóg EU AI Act, warunki licencji LGPL-2.1 konwertera STEP i treść zastrzeżenia cenowego.

## Co zrobił agent, a co ja

„Ja” to autor i właściciel PartPark. „Agent” to Claude w trybie Cowork (Anthropic), z którym budowałem aplikację.

### Ja

- Wymyśliłem produkt i napisałem brief: problem, użytkownik, wartość i wymagania do MVP.
- Podejmowałem decyzje o zakresie i o każdej zmianie: role, dostęp klienta do produktów, wysyłka przez usługę pocztową, limit zapytań, napis o AI, przycisk „Wyślij” i inne. Każda decyzja jest zapisana moimi słowami w [docs/otwarte-kwestie.md](./docs/otwarte-kwestie.md).
- Testowałem prototyp z ludźmi: pokaz dwóm osobom testującym i peer test z trzema osobami z kursu ([docs/wyniki-testow.md](./docs/wyniki-testow.md)).
- Mam konta GitHub, Vercel, Supabase i skrzynkę platformy. Klucz publiczny Supabase wpisałem w Vercel sam. Hasła, kody z aplikacji uwierzytelniającej i klucze wpisuję tylko ja.
- Logowałem się kontami w aplikacji i sprawdzałem ekrany ręcznie; zgłaszałem uwagi z użycia, np. że nie widać, czy zapytanie wysłano.
- Zgadzałem się na zmiany nieodwracalne albo dotyczące bezpieczeństwa: usunięcie zbędnych projektów w Vercel i Supabase oraz wyłączenie „Verify JWT with legacy secret” w funkcji wysyłki.

### Agent

- Napisał kod aplikacji w `app/`, migracje, dane przykładowe i funkcję wysyłki w `supabase/`, testy i narzędzie do miniatur; poprawiał prototyp do wersji 12.
- Napisał dokumenty na podstawie briefu i moich decyzji: `SPEC.md`, wzory ekranów MVP w `DESIGN.md`, oba pliki README, `docs/otwarte-kwestie.md`, oraz prezentację projektu.
- Wdrażał na moich kontach, przez moją przeglądarkę i na moje polecenie: wgrywał pliki na GitHub, wykonywał migracje w Supabase po sprawdzeniu sum SHA-256, wdrażał funkcję wysyłki, ustawiał projekt i zmienne w Vercel (poza kluczem publicznym).
- Sprawdzał każdą zmianę: testy, świeża kopia z GitHuba, zapytania w imieniu kont na prawdziwej bazie, wdrożona strona bez logowania.
- Swoje założenia, przyjęte bez mojej decyzji, zapisywał osobno jako „Moje założenia” w `docs/otwarte-kwestie.md`.
- Czego nie robił: nie wpisywał haseł, kodów ani kluczy, nie logował się kontami aplikacji, nie wysłał żadnej wiadomości e-mail i nie sprawdzał ekranów po zalogowaniu na wdrożonej stronie.

### Co zostało do zrobienia

Lista czynności i otwartych pozycji jest w [docs/otwarte-kwestie.md](./docs/otwarte-kwestie.md), części 1 i 2. Najważniejsze: klucz `RESEND_API_KEY` i próba wysyłki, własna domena nadawcy przed wysyłką do prawdziwych biur obsługi klienta, próba na plikach STEP producenta i ocena prawna napisu o AI.

## Trzy panele aplikacji

Po zalogowaniu konto widzi panel swojej roli. Konto z kilkoma rolami, np. Administrator i Klient, przełącza panel w nagłówku. O tym, co widzi i zmienia każda rola, decydują reguły dostępu w bazie, a nie sam ekran.

### Panel Klienta

Dla serwisanta, który widzi uszkodzoną część, ale nie zna jej indeksu.

- **Katalog:** wszystkie produkty z opublikowaną wersją sBoM, od każdego producenta, z miniaturą modelu.
- **Części:** model 3D do obracania i rozsuwania; kliknięta część zmienia kolor, a aplikacja sama dobiera komplet elementów zależnych z cenami poglądowymi „ok.”.
- **Zapytanie:** pozycje pogrupowane po producentach, suma szacunkowa netto, zastrzeżenie cenowe i formularz z domyślnymi danymi firmy.
- **Potwierdzenie:** numer zapytania, adres biura obsługi klienta (BOK) producenta, podgląd i pobranie plików PDF i XML. Gdy wysyłka jest włączona, zapytanie wychodzi e-mailem do BOK, a odpowiedź BOK trafia na e-mail klienta i do PartPark.
- **Moje zapytania:** każde utworzone zapytanie ze stanem wysyłki („nie wysłane”, „wysłane e-mailem”, „wysyłka nieudana”), przyciskiem „Wyślij” albo „Wyślij ponownie” i statusem od producenta („w przygotowaniu”, „oferta wysłana”).

### Panel Producenta (sBoM Studio)

Dla właściciela produktu po stronie producenta. Producent widzi i zmienia wyłącznie produkty i dane swojego producenta.

- **Repozytorium:** modele producenta z wersją i stanem; nowy produkt z pliku STEP do 20 MB, zamienianego na model w przeglądarce.
- **Przegląd:** zatwierdzanie części zamiennych, indeks, cena poglądowa i komplet; zmiany leżą w wersji roboczej, której klient nie widzi.
- **Publikacja:** nowa wersja sBoM trafia do katalogu klientów; część bez indeksu albo ceny blokuje publikację. Przy publikacji powstaje miniatura do katalogu.
- **Cennik:** nowe ceny w wierszu albo z pliku CSV, wersje cennika, trend i historia cen.
- **Zapytania:** zapytania klientów do producenta i status widoczny dla klienta.
- **Poczta:** adres biura obsługi klienta, na który wychodzą zapytania.

### Panel Administratora

Dla administratora PartPark.

- **Konta i role:** lista kont, role Klient i Producent (przy roli Producent wybór producenta), kilka ról na jednym koncie, liczba kont według ról i lista wszystkich produktów.
- Zaproszenia, rolę administratora, reset hasła i aplikacji uwierzytelniającej administrator obsługuje w panelu Supabase.

### Wspólne dla wszystkich paneli

- **Logowanie:** e-mail, hasło (co najmniej 12 znaków) i kod z aplikacji uwierzytelniającej. Bez kodu baza nie zwraca żadnego wiersza. Nowy użytkownik dostaje jednorazowy link i sam ustawia hasło.
- **Oznaczenie AI:** model 3D i miniatury mają w prawym dolnym rogu napis „Wygenerowano przy pomocy AI” (decyzja właściciela PartPark z 2026-12-08).

## Prototyp

W przeglądarce: https://partpark-prototype.vercel.app/partpark-prototyp.html

Bez internetu: otwórz plik [`prototype/partpark-prototyp.html`](./prototype/partpark-prototyp.html) dwuklikiem na komputerze. Plik działa bez instalacji.

Prototyp nie ma logowania. Ma dwie ścieżki, przełączane w nagłówku:

- **Klient:** Produkt → Części → Zapytanie → Potwierdzenie.
- **Producent · sBoM Studio:** Repozytorium → Przegląd → Publikacja → Cennik.

Praca nad prototypem (w katalogu głównym repozytorium, Node.js 20 lub nowszy):

```bash
npm install                      # biblioteki: three.js, jsPDF, JSZip, Playwright
npm run build                    # składa prototype/partpark-prototyp.html ze źródeł
npx playwright install chromium  # raz, przed pierwszym uruchomieniem testów
npm test                         # budowanie i trzy zestawy testów
```

Szczegóły są w [prototype/README.md](./prototype/README.md).

## Struktura repozytorium

```text
PartPark/
├── README.md                  ten plik
├── SPEC.md                    specyfikacja MVP (7 sekcji)
├── DESIGN.md                  system projektowy
├── DESIGN-LICENSE.md          źródło i licencja DESIGN.md oraz krojów pisma
├── package.json               skrypty budowania i testów prototypu
├── package-lock.json          dokładne wersje zależności prototypu
├── .gitignore
├── .gitattributes
├── app/                       aplikacja MVP (React + TypeScript, Vite)
│   ├── README.md              zabezpieczenia, pliki, testy, uruchomienie na Supabase i Vercel
│   ├── .env.example           nazwy zmiennych środowiskowych strony
│   ├── src/screens/           ekrany: logowanie, Panel Klienta, sBoM Studio, Panel Administratora, listy zapytań
│   ├── src/lib/               dostęp do danych: katalog, zapytania, sBoM Studio, cennik, import STEP, poczta
│   ├── src/viewer/            model 3D (three.js) i miniatury produktów
│   ├── tests/                 testy bazy (PGlite) i ekranów (Playwright)
│   ├── tools/miniatury.mjs    tworzy miniatury produktów z danych przykładowych
│   └── vercel.json            nagłówki bezpieczeństwa
├── supabase/
│   ├── migrations/            tabele, reguły dostępu i funkcje bazy (14 plików, wykonywanych po kolei)
│   ├── functions/wyslij-zapytanie/  funkcja wysyłki zapytania e-mailem
│   ├── seed.sql               dane pilotażu: trzy produkty z prototypu
│   ├── seed-rowery.sql        dane przykładowe „Rowery”: cztery produkty Producenta E
│   ├── seed-miniatury.sql     miniatury siedmiu produktów
│   └── config.jsonc           ustawienia logowania dla pracy lokalnej
├── docs/
│   ├── brief.md               brief: problem, użytkownik, wartość, zakres, wymagania do MVP
│   ├── wyniki-testow.md       uwagi osób testujących i co z nich wynikło
│   ├── otwarte-kwestie.md     decyzje właściciela, rzeczy do zrobienia i założenia do sprawdzenia
│   ├── specyfikacja.md        szeroka specyfikacja 2.4 (archiwum)
│   ├── kurs/                  odpowiedzi do zadań kursu (PR1, PR2)
│   └── szkice/                materiały robocze
└── prototype/
    ├── README.md              opis źródeł, budowania i testów prototypu
    ├── THIRD-PARTY-NOTICES.md licencje bibliotek i kroju użytych w prototypie
    ├── partpark-prototyp.html plik gotowy do otwarcia (wynik budowania)
    ├── src/                   źródła: page.html, app.js, fonts/
    ├── scripts/build.js       budowanie
    └── tests/                 testy w przeglądarce (Playwright)
```

## Dokumentacja

| Plik | Co zawiera | Kiedy czytać |
|---|---|---|
| [SPEC.md](./SPEC.md) | Zakres MVP (M1–M13), ekrany, user stories US1–US14 z kryteriami „Sprawdzam”, kierunek budowy | Przed każdą zmianą funkcji |
| [DESIGN.md](./DESIGN.md) | Kolory, typografia, ramka aplikacji, komponenty, dostępność, język; wzory ekranów MVP w sekcjach 6.14–6.19 | Przy każdym ekranie |
| [app/README.md](./app/README.md) | Zabezpieczenia, pliki aplikacji, testy, uruchomienie na Supabase i Vercel krok po kroku, zapytania SQL do kont, historia wdrożeń | Przed pracą nad aplikacją i przed wdrożeniem |
| [docs/otwarte-kwestie.md](./docs/otwarte-kwestie.md) | Decyzje właściciela PartPark, czynności po jego stronie i założenia do sprawdzenia | Przed każdym kolejnym etapem |
| [docs/brief.md](./docs/brief.md) | Brief prototypu i wymagania do MVP dodane po prototypie | Żeby sprawdzić, czy funkcja jest w zakresie |
| [docs/wyniki-testow.md](./docs/wyniki-testow.md) | Wyniki testów z użytkownikami i zmiany, które z nich wynikły | Po każdym teście |
| [DESIGN-LICENSE.md](./DESIGN-LICENSE.md) | Źródło DESIGN.md, licencja CC BY 4.0, licencje krojów | Przed udostępnieniem DESIGN.md innym |
| [docs/specyfikacja.md](./docs/specyfikacja.md) | Specyfikacja 2.4: formaty danych, XML zapytania, architektura | Archiwum. Przy różnicach obowiązuje SPEC.md |
| [docs/kurs/](./docs/kurs/) | Odpowiedzi do pól formularzy PR1 i PR2 | Przy oddawaniu zadań kursu |

## Zasady

- **Dane fikcyjne.** W aplikacji, prototypie i przykładach nie ma imion i nazwisk, adresów, telefonów ani nazw firm. Zamiast osób są role („Serwisant”), producenci nazywają się „Producent B” do „Producent E”, a adresy e-mail mają domenę `.example`. Wyjątkiem jest skrzynka platformy part.park@proton.me.
- **Ceny są poglądowe.** Każda kwota ma dopisek „ok.” albo „szacunkowo netto”; ostateczną ofertę przesyła biuro obsługi klienta producenta.
- **Zakres pilnuje SPEC.md.** Funkcja, której nie ma w briefie ani w decyzjach właściciela, trafia do kolumny „Poza zakresem”. Pytanie bez odpowiedzi ma oznaczenie `[DO USTALENIA: …]`.
- **Najpierw baza, potem strona.** Migrację wykonuje się w projekcie Supabase przed wdrożeniem kodu, który jej potrzebuje, a każda zmiana bazy działa też ze starszą wersją strony. Funkcję wysyłki wdraża się po migracji, a przed stroną.
- **Plik gotowy do otwarcia jest w repozytorium.** Po każdej zmianie w `prototype/src/` uruchom `npm run build` i zapisz w tym samym commicie źródła razem z `prototype/partpark-prototyp.html`.
- **Sekrety nie trafiają do repozytorium.** Pliki `.env` są pominięte w `.gitignore`; klucz usługi pocztowej jest sekretem funkcji w Supabase, a w przeglądarce jest tylko klucz publiczny.

## Licencje

| Co | Licencja |
|---|---|
| `DESIGN.md` | Creative Commons Uznanie autorstwa 4.0 (CC BY 4.0). Treść i nota w [DESIGN-LICENSE.md](./DESIGN-LICENSE.md) |
| Kod aplikacji i prototypu oraz pozostałe dokumenty | Bez licencji: wszelkie prawa zastrzeżone. Decyzja właściciela PartPark z 2026-12-05 |
| Biblioteki aplikacji | React, three.js, supabase-js, jsPDF i fflate (MIT); `occt-import-js` i Open CASCADE (LGPL-2.1); krój DejaVu Sans (licencja Bitstream Vera). Zbudowana aplikacja podaje teksty licencji jsPDF, fflate, DejaVu Sans, `occt-import-js` i Open CASCADE pod adresem `/licenses/` |
| Biblioteki i krój osadzone w prototypie | three.js (MIT), jsPDF (MIT), JSZip (MIT albo GPLv3), DejaVu Sans (licencja Bitstream Vera). Teksty w [prototype/THIRD-PARTY-NOTICES.md](./prototype/THIRD-PARTY-NOTICES.md) |
| Kroje Bricolage Grotesque, Figtree i JetBrains Mono | SIL Open Font License 1.1 |
