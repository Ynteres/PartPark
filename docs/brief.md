# Brief: PartPark, części zamienne z modelu serwisowego dla dowolnego produktu

## 1. Problem

Serwisant firmy utrzymaniowej zgłosił mailem do producenta urządzenia „łożysko do wymiany” i dołączył zdjęcie. Biuro obsługi klienta producenta wysłało samo łożysko. Na miejscu okazało się, że do wymiany potrzebne są też nowe uszczelnienie, śruby zabezpieczające i smar. Urządzenie stało wyłączone z użytku jeszcze dwa tygodnie, a serwisant musiał przyjechać drugi raz. Producent nie miał gotowej listy elementów potrzebnych do tej wymiany, więc biuro obsługi klienta ustalało ją ręcznie z konstruktorem.

## 2. Użytkownik

**Klient:** serwisant albo pracownik utrzymania ruchu, który stoi przy uszkodzonym produkcie z telefonem w ręku. Wie, który element jest zepsuty, bo go widzi. Nie zna jego nazwy ani indeksu i nie wie, jakie elementy zależne są potrzebne do poprawnej wymiany.

**Właściciel produktu po stronie producenta:** osoba, która odpowiada za poprawną definicję sBoM i cennik poglądowy. Widzi wszystkie produkty swojego producenta i sam zatwierdza publikację. Ma plik STEP albo rysunek PNG produktu i wie, które części się zużywają. Raz przygotowuje model serwisowy, komplety i ceny w module sBoM Studio, żeby nikt nie ustalał ich ręcznie przy każdym zgłoszeniu.

Biuro obsługi klienta producenta odbiera zapytanie i przesyła ostateczną ofertę. Jego praca zostaje poza prototypem.

## 3. Wartość

Klient wskazuje uszkodzoną część palcem na modelu produktu i nie musi znać indeksu. Elementy zależne dobierają się same, więc przed wysłaniem widzi cały komplet i orientacyjny koszt, a naprawa kończy się w jednym wyjeździe.

Właściciel produktu przygotowuje model serwisowy raz. Każda zatwierdzona zmiana sBoM i cen poglądowych trafia do wszystkich klientów producenta po jednej publikacji, a biuro obsługi klienta dostaje zapytanie z indeksami gotowe do wyceny.

Rozwiązanie nie jest związane z jedną branżą. Działa dla każdego produktu, który ma etap serwisu części zamiennych.

## 4. Zakres

Prototyp pokazuje dwie osobne ścieżki, każdą na telefonie i na komputerze. Przełącznik perspektywy w nagłówku zastępuje logowanie. Każda perspektywa ma własny pasek czterech kroków: klient nie widzi ekranów sBoM Studio, a w sBoM Studio nie ma katalogu ani zapytania. Każdy krok to jeden ekran, który mieści się w oknie bez przewijania strony, a pasek kroków pokazuje, na którym etapie jest użytkownik.

**Ścieżka klienta** (od pierwszego do ostatniego ekranu)

- **Ekran K1 · Wybór produktu:** katalog kilku fikcyjnych produktów różnych producentów i branż (wózek paletowy, krzesło obrotowe, pompa; do wersji 11 prototypu także karuzela i huśtawka).
- **Ekran K2 · Model serwisowy:** model można obracać w każdą stronę, przybliżać i rozstrzelić. Kliknięcie zaznacza część innym kolorem, a elementy zależne podświetlają się same. Można zaznaczyć dowolną liczbę części.
- **Ekran K3 · Zapytanie ofertowe:** pozycje z indeksami, ilościami i cenami poglądowymi, pogrupowane po producentach, formularz danych i przycisk „Wyślij zapytanie ofertowe”.
- **Ekran K4 · Potwierdzenie:** podgląd pliku PDF i XML zapytania dla każdego producenta, z możliwością pobrania.
- **Ekran pomocniczy · Instrukcje wymiany:** dla każdej zaznaczonej części kroki wymiany, narzędzia, momenty dokręcenia i pozycje z kompletu. Otwiera się z paska kroków, poza numeracją K1–K4. Dopisany do briefu 2026-12-05, po oddaniu PR1.

**Ścieżka producenta: moduł sBoM Studio** (dla właściciela produktu)

- **Ekran S1 · Repozytorium i import:** lista modeli serwisowych z wersją i stanem. Import pliku STEP (przebieg pokazany na modelu przykładowym) albo PNG (obszary części zaznaczane ręcznie na obrazie).
- **Ekran S2 · Przegląd modelu i sBoM:** elementy z propozycjami automatu (pewność i uzasadnienie). Właściciel produktu zatwierdza lub odrzuca każdą propozycję, ustawia indeks, cenę poglądową i komplet elementów zależnych oraz dopisuje indeksy ręcznie.
- **Ekran S3 · Publikacja:** nowa wersja sBoM z cenami poglądowymi trafia do katalogu klientów. „Zobacz jako klient” pokazuje wynik w perspektywie klienta.
- **Ekran S4 · Cennik poglądowy:** masowa aktualizacja cen z pliku CSV z podglądem zmian przed publikacją, wzorcowy plik CSV do pobrania, historia cen każdego indeksu i trend ceny w trzech stanach: wzrost, stała, spadek.

Ścieżki łączy tylko publikacja: klient widzi wyłącznie wersję sBoM i ceny opublikowane w sBoM Studio.

**Poza prototypem:** prawdziwa konwersja plików STEP, automatyczne rozpoznawanie części na własnych obrazach, wysyłanie e-maili, logowanie, konta producentów i uprawnienia, praca biura obsługi klienta i ostateczna oferta, płatności, integracja z ERP, ceny indywidualne, aplikacje w sklepach mobilnych. Wszystkie dane (producenci, produkty, indeksy, ceny) są fikcyjne.

## 5. Co testujemy

**Założenie o użyteczności:** klient bez podpowiedzi znajdzie i zaznaczy wskazaną część na modelu, zauważy dobrany komplet i zrozumie, że wysyła zapytanie, a ceny są poglądowe. Nie potwierdzi się, jeśli co najmniej dwóch z trzech testerów nie zaznaczy części w ciągu dwóch minut albo po wysłaniu powie, że kupił części w pokazanej cenie.

**Założenie o technologii:** jeden plik HTML z biblioteką 3D, bez serwera, wyświetli model z rozstrzałem i pozwoli zaznaczać części dotykiem na telefonie tak samo jak myszą, a część zatwierdzona i opublikowana w sBoM Studio od razu pojawi się u klienta i w pliku XML zapytania. Nie potwierdzi się, jeśli na telefonie któregoś testera model się nie wczyta, jeśli w więcej niż jednej z pięciu prób dotknięcie obróci model zamiast zaznaczyć część, albo jeśli opublikowanej części zabraknie w pliku XML.

## 6. Wymagania do MVP dodane po prototypie (2026-11-22)

Prototyp pokazał obie ścieżki na danych fikcyjnych. Aplikacja MVP ma dodatkowo spełnić wymagania, które właściciel PartPark podał po przejściu prototypu:

- **Skala:** ok. 500 klientów łącznie, ok. 100 pracuje online w ciągu dnia. Właściciel produktu (Product Owner), który przygotowuje sBoM i aktualizuje cennik, jest przeważnie jeden na producenta i ma wiele produktów.
- **Autoryzacja:** logowanie jest wymagane, z drugim składnikiem (MFA).
- **Serwer pocztowy:** aplikacja jest zintegrowana z serwerem pocztowym. Zapytanie ofertowe trafia e-mailem do biura obsługi klienta producenta.
- **Claude AI:** aplikacja ma konfigurowalne połączenie z API Claude AI, używane do generowania modeli 3D w sBoM Studio.
- **ERP:** integracja z ERP producenta w zakresie indeksów i cen jest opcjonalna.
- **Moduł administratora:** wszystkie te elementy techniczne konfiguruje się w osobnym module administratora. Administratora nominuje przedsiębiorstwo, które produkuje dany produkt.
- **Zaplecze:** Supabase.

Logowanie, wysyłanie e-maili i integracja z ERP są na liście „Poza prototypem” w części 4: w prototypie ich nie ma, w MVP są.

**Ustalenia właściciela PartPark (2026-11-22):**

- Drugim składnikiem logowania jest aplikacja uwierzytelniająca.
- Konta klientów, właścicieli produktu i administratorów producenta zakłada administrator PartPark.
- Klient widzi produkty tylko wskazanych producentów. Może wysłać do administratora wniosek o nadanie kolejnych uprawnień.
- Gdy serwer pocztowy odrzuci wiadomość, klient dostaje informację, że ma skontaktować się z biurem obsługi klienta i wysłać zapytanie ofertowe na ustalony adres e-mail.
- Formularz zapytania bierze domyślne dane firmy klienta.
- Claude AI generuje modele 3D z rysunków DWG, zdjęć PNG i plików STEP.
- Moduł administratora ma ustawienia dotyczące MFA.
- Dane są przechowywane w Unii Europejskiej.
- Rodzaj serwera pocztowego podaje administrator producenta, największy plik STEP podaje producent, a treść zastrzeżenia cenowego ustala prawnik.

**Ustalenia właściciela PartPark (2026-12-05):**

- Kolejny etap to MVP z Supabase. Demo prototypu bez bazy działa na Vercel jako etap 0.
- Na starcie MVP jest od jednego do trzech producentów, a największy ma do 20 produktów. Pilotaż nie obejmuje placów zabaw; pozostałe branże z prototypu zostają: intralogistyka, meble biurowe i pompy przemysłowe. Produkty placów zabaw są też usunięte z prototypu i z demo (wersja 12).
- Konta, przypisania producentów i domyślne dane firmy (sześć pól formularza zapytania) wprowadza administrator PartPark w panelu Supabase. Klient może zmienić dane dla jednego zapytania.
- Hasło albo aplikację uwierzytelniającą resetuje ręcznie administrator PartPark.
- Nowy użytkownik dostaje e-mailem jednorazowy link i sam ustawia hasło. Zastępuje to wcześniejsze ustalenie o haśle wysyłanym e-mailem.
- Klient widzi tylko produkty, które wskazał mu administrator PartPark, a nie cały katalog producenta.
- Logują się trzy role: klient, producent (właściciel produktu w sBoM Studio) i administrator platformy.
- Aplikacja MVP powstaje w React z TypeScript i działa na Vercel.
- Część zamienna bez ceny poglądowej blokuje publikację, tak jak część bez indeksu.
- Po odrzuceniu wiadomości klient może pobrać pliki PDF i XML.
- Wniosek o dostęp do produktów kolejnego producenta to e-mail do administratora PartPark.
- Poczta: każdy producent ma własny serwer pocztowy i może go skonfigurować w module administratora, a w wersji demo używamy jednego testowego konta gmail.com: dla celów demonstracyjnych serwerem poczty jest gmail.com. W pierwszym wydaniu producent ustawia tylko adres BOK. Konto gmail.com zastąpił 2026-12-08 adres part.park@proton.me (niżej).
- Claude AI wchodzi po MVP. Dostaje zdjęcia PNG oraz rysunki DWG zapisane jako PDF albo PNG. Pliku STEP aplikacja do Claude nie wysyła.
- Plik STEP zamienia się na model w przeglądarce właściciela produktu. Import obsługuje pliki STEP do 20 MB. Pliki STEP do prób ma właściciel PartPark lokalnie.
- Treść robocza zastrzeżenia cenowego obowiązuje w MVP i w wersji demo. Prawnik zatwierdza ją przed startem produkcyjnym.
- Pierwsze wydanie to funkcje must-have ze SPEC.md, bez daty.
- Instrukcje wymiany są w zakresie jako funkcja nice-to-have.
- Ustawienia MFA w module administratora dają wybór drugiego składnika: kod na e-mail, kod SMS albo aplikacja Google Authenticator. W pierwszym wydaniu drugim składnikiem jest aplikacja uwierzytelniająca.
- Ekran logowania ma być zaprojektowany według najlepszych praktyk cyberbezpieczeństwa.

**Ustalenia właściciela PartPark (2026-12-06):**

- Aplikacja ma panel administratora, w którym administrator PartPark przypisuje kontom role: Klient albo Producent.
- Klient widzi wszystkie opublikowane produkty. Zastępuje to ustalenia z 2026-11-22 i 2026-12-05, według których klient widział tylko wskazane produkty, oraz wniosek o dostęp do produktów kolejnego producenta.
- Producent widzi wyłącznie swoje produkty i ich dane. Produktów i danych pozostałych producentów nie widzi.
- sBoM Studio dostaje ekran „Cennik” oraz dodawanie nowego produktu z importem pliku STEP.
- Jedno konto może mieć kilka ról i wybiera perspektywę po zalogowaniu (ustalenie z 2026-12-07). Zastępuje to zasadę „jedno konto, jedna rola”.
- Baza dostaje dane przykładowe z kategorii „Rowery”: górski, szosowy, turystyczny i dziecięcy, z sBoM, cenami, kompletami i instrukcjami naprawczymi. Inspiracją mogą być katalogi sklepów rowerowych; dane w bazie są fikcyjne i nie powtarzają niczyich produktów ani cen.

**Ustalenia właściciela PartPark (2026-12-08):**

- Zapytania ofertowe klientów wychodzą zawsze z adresu part.park@proton.me. Zastępuje to testowe konto gmail.com z 2026-12-05.
- W wersji demo sekcja „Poczta” modułu administratora producenta też używa adresu part.park@proton.me jako adresu BOK.
- Domyślne dane firmy klienta w wersji demo są fikcyjne.
- Ekran logowania podaje adres kontaktowy part.park@proton.me.
- Zapytanie wysyła usługa pocztowa z API, bo wysyłka z programu z adresu @proton.me jest niepewna. Odpowiedź biura obsługi klienta trafia na e-mail klienta i na part.park@proton.me. W wersji demo konto usługi jest założone na part.park@proton.me i bez własnej domeny wysyła tylko na ten adres.
- Jedno konto klienta wysyła najwyżej 20 zapytań na dobę; wysłane zapytania są zapisane w bazie.
- Adres biura obsługi klienta ustawia konto z rolą Producent, w sekcji „Poczta” w sBoM Studio.
- Każde konto, które dostaje rolę Klient, dostaje fikcyjne dane domyślne firmy, jeśli ich nie ma.
- Grafiki mają w prawym dolnym rogu napis „Wygenerowano przy pomocy AI”: miniatury w katalogu, model 3D w aplikacji (u klienta i w sBoM Studio) i zrzuty ekranu w prezentacji, na wszystkich modelach, także z plików STEP. Właściciel PartPark wskazuje to jako wymaganie EU AI Act; czy napis je spełnia, ocenia prawnik.
- Klient ma listę „Moje zapytania” z każdym utworzonym zapytaniem, także bez wysyłki e-mailem, z podglądem i ponownym pobraniem plików. Status zapytania („w przygotowaniu”, „oferta wysłana”) ustawia producent, a klient go widzi. Zastępuje to wyłączenie listy zapytań z zakresu.
- Karty w katalogu mają miniaturę produktu, utworzoną z modelu 3D.
- Przy niewysłanym zapytaniu jest przycisk „Wyślij”, a po nieudanej wysyłce „Wyślij ponownie”, na liście „Moje zapytania” i na ekranie „Potwierdzenie”. Dopóki wysyłka e-mailem z aplikacji nie jest włączona, przycisk jest nieaktywny i ma wyjaśnienie.
