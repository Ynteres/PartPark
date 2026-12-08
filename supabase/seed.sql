-- Dane pilotażu do pracy lokalnej i do pierwszego uruchomienia: trzech producentów i trzy produkty
-- z prototypu w wersji 12. Dane są fikcyjne. Kont użytkowników tu nie ma: zakłada je administrator
-- PartPark zaproszeniem w panelu Supabase (opis w app/README.md).

-- Adres biura obsługi klienta w wersji demo jest jeden dla wszystkich producentów: skrzynka platformy
-- part.park@proton.me (decyzja właściciela PartPark z 2026-12-08).
insert into public.producers (name, bok_email) values
  ('Producent B', 'part.park@proton.me'),
  ('Producent C', 'part.park@proton.me'),
  ('Producent D', 'part.park@proton.me')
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

-- ---------------------------------------------------------------------------------------------
-- Dane ścieżki klienta „Produkt → Części”: opublikowane wersje sBoM, części, komplety, ceny
-- poglądowe i kształty modeli trzech produktów pilotażu. Przeniesione z prototypu w wersji 12.
-- Dane są fikcyjne. Każde polecenie można wykonać ponownie: istniejących wierszy nie zmienia.
-- ---------------------------------------------------------------------------------------------

-- Opublikowana wersja sBoM.
update public.products set sbom_version = 2, sbom_published_on = '2026-11-03' where code = 'PT-2500' and sbom_version is null;
update public.products set sbom_version = 7, sbom_published_on = '2026-11-15' where code = 'ER-300' and sbom_version is null;
update public.products set sbom_version = 4, sbom_published_on = '2026-11-12' where code = 'HT-50-160' and sbom_version is null;

-- Indeksy serwisowe producentów z cenami poglądowymi.
insert into public.service_items (producer_id, code, name, price_net)
select p.id, v.code, v.name, v.price
from (values
  ('Producent B', 'SRV-KS-640', 'Kołek sprężysty 6×40', 1.20),
  ('Producent B', 'SRV-LZ-6204', 'Łożysko kulkowe 6204-2RS', 14.50),
  ('Producent B', 'SRV-OH-HLP46', 'Olej hydrauliczny HLP 46, 1 l', 31.00),
  ('Producent B', 'SRV-PS-Z20', 'Pierścień osadczy Z20', 1.90),
  ('Producent B', 'SRV-SB-M1030', 'Śruba zabezpieczająca M10×30 kl. 8.8', 3.20),
  ('Producent B', 'SRV-SB-M620', 'Śruba M6×20 z łbem walcowym', 0.90),
  ('Producent B', 'SRV-SM-LT2-400', 'Smar łożyskowy LT-2, 400 g', 38.00),
  ('Producent B', 'SRV-SP-DY', 'Sprężyna powrotna dyszla', 17.00),
  ('Producent B', 'SRV-SW-20', 'Sworzeń Ø20×120 z zawleczką', 34.00),
  ('Producent B', 'SRV-ZW-4', 'Zawleczka 4×40 A2', 0.60),
  ('Producent C', 'SRV-KL-243-10', 'Klej do gwintów średni, 10 ml', 29.00),
  ('Producent C', 'SRV-OT-3S', 'Osłona teleskopowa siłownika', 19.00),
  ('Producent C', 'SRV-SB-M620', 'Śruba M6×20 z łbem walcowym', 0.90),
  ('Producent C', 'SRV-SB-M8G', 'Śruba z łbem grzybkowym M8×40 A2', 2.10),
  ('Producent C', 'SRV-ZS-M8', 'Zaślepka antywandalowa M8', 0.90),
  ('Producent D', 'SRV-KL-243-10', 'Klej do gwintów średni, 10 ml', 29.00),
  ('Producent D', 'SRV-NS-M10', 'Nakrętka samohamowna M10 A2', 1.40),
  ('Producent D', 'SRV-NW-M12', 'Nakrętka wirnika M12', 11.00),
  ('Producent D', 'SRV-OR-1403', 'O-ring 140×3 EPDM', 9.80),
  ('Producent D', 'SRV-PD-M10', 'Podkładka M10 A2', 0.40),
  ('Producent D', 'SRV-PS-W40', 'Pierścień osadczy Segera W40', 6.90),
  ('Producent D', 'SRV-SB-M1030', 'Śruba zabezpieczająca M10×30 kl. 8.8', 3.20),
  ('Producent D', 'SRV-SB-M1270', 'Śruba M12×70 kl. 8.8', 4.10),
  ('Producent D', 'SRV-SM-LT2-400', 'Smar łożyskowy LT-2, 400 g', 38.00),
  ('Producent D', 'SRV-SR-40628', 'Semmering 40×62×8 NBR', 24.50),
  ('Producent D', 'SRV-UP-DN50', 'Uszczelka płaska DN50', 6.40),
  ('Producent D', 'SRV-WP-6625', 'Wpust pryzmatyczny 6×6×25', 3.60),
  ('Producent D', 'SRV-WS-GR28', 'Wkładka elastyczna sprzęgła GR28', 42.00)
) as v (producer, code, name, price)
join public.producers p on p.name = v.producer
on conflict (producer_id, code) do nothing;

-- Elementy modeli: części zamienne z indeksem i ceną, pozostałe elementy tylko z kształtem.
insert into public.parts (product_id, key, group_name, name, is_spare, index_code, price_net, explode, geometry, sort_order)
select pr.id, v.key, v.group_name, v.name, v.is_spare, v.index_code, v.price_net, v.explode::real[], v.geometry::jsonb, v.sort_order
from (values
  ('PT-2500', 'pump', 'Hydraulika', 'Pompa hydrauliczna kompletna', true, 'PT-2500-02', 1240.00, '{-0.15,0.3,0}', '[{"t":"cyl","a":[0.05,0.05,0.3,28],"c":"#5e676d","p":[-0.15,0.35,0]},{"t":"box","a":[0.14,0.1,0.14],"c":"#3a4a5c","p":[-0.15,0.25,0]}]', 1),
  ('PT-2500', 'tiller', 'Sterowanie', 'Dyszel z uchwytem', true, 'PT-2500-03', 420.00, '{-0.4,0.45,0}', '[{"t":"cyl","a":[0.022,0.022,0.7024,16],"c":"#34393d","p":[-0.335,0.81,0],"q":[0,0,0.2421,0.9702]},{"t":"cyl","a":[0.02,0.02,0.34,16],"c":"#34393d","p":[-0.5,1.12,0],"q":[0.7071,0,0,0.7071]}]', 2),
  ('PT-2500', 'lever', 'Sterowanie', 'Dźwignia sterująca 3-pozycyjna', true, 'PT-2500-04', 96.00, '{-0.4,0.6,0.3}', '[{"t":"box","a":[0.05,0.13,0.04],"c":"#2f6db5","p":[-0.455,1.04,0.07]}]', 3),
  ('PT-2500', 'sw1', 'Koła i rolki', 'Koło sterujące Ø180 poliuretan #1', true, 'PT-2500-05', 138.00, '{-0.2,0,-0.3}', '[{"t":"cyl","a":[0.09,0.09,0.05,28],"c":"#3c9a6b","p":[-0.15,0.09,-0.1],"q":[0.7071,0,0,0.7071]}]', 4),
  ('PT-2500', 'sw2', 'Koła i rolki', 'Koło sterujące Ø180 poliuretan #2', true, 'PT-2500-05', 138.00, '{-0.2,0,0.3}', '[{"t":"cyl","a":[0.09,0.09,0.05,28],"c":"#3c9a6b","p":[-0.15,0.09,0.1],"q":[0.7071,0,0,0.7071]}]', 5),
  ('PT-2500', 'lr1', 'Koła i rolki', 'Rolka widłowa Ø80×93 #1', true, 'PT-2500-07', 64.00, '{0.3,0,-0.25}', '[{"t":"cyl","a":[0.04,0.04,0.1,28],"c":"#3c9a6b","p":[1.08,0.04,-0.19],"q":[0.7071,0,0,0.7071]}]', 6),
  ('PT-2500', 'lr2', 'Koła i rolki', 'Rolka widłowa Ø80×93 #2', true, 'PT-2500-07', 64.00, '{0.3,0,0.25}', '[{"t":"cyl","a":[0.04,0.04,0.1,28],"c":"#3c9a6b","p":[1.08,0.04,0.19],"q":[0.7071,0,0,0.7071]}]', 7),
  ('PT-2500', 'axle', 'Koła i rolki', 'Oś kół sterujących Ø20', false, null, null::numeric, '{-0.45,0,0}', '[{"t":"cyl","a":[0.012,0.012,0.3,16],"c":"#a6b0b6","p":[-0.15,0.09,0],"q":[0.7071,0,0,0.7071]}]', 8),
  ('PT-2500', 'rods', 'Rama', 'Cięgna popychaczy (para)', false, null, null::numeric, '{0,0,0}', '[{"t":"cyl","a":[0.008,0.008,0.99,16],"c":"#a6b0b6","p":[0.525,0.045,-0.19],"q":[0,0,-0.7071,0.7071]},{"t":"cyl","a":[0.008,0.008,0.99,16],"c":"#a6b0b6","p":[0.525,0.045,0.19],"q":[0,0,-0.7071,0.7071]}]', 9),
  ('PT-2500', 'frame', 'Rama', 'Rama wideł 1150×540', false, null, null::numeric, '{0,0.22,0}', '[{"t":"box","a":[1.15,0.05,0.16],"c":"#f0b429","p":[0.6,0.085,-0.19]},{"t":"box","a":[1.15,0.05,0.16],"c":"#f0b429","p":[0.6,0.085,0.19]},{"t":"box","a":[0.1,0.42,0.54],"c":"#f0b429","p":[-0.02,0.27,0]}]', 10),
  ('ER-300', 'seat', 'Siedzisko i oparcie', 'Siedzisko tapicerowane', true, 'ER-300-01', 289.00, '{0,0.28,0}', '[{"t":"box","a":[0.48,0.07,0.46],"c":"#2f6db5","p":[0.02,0.505,0]}]', 1),
  ('ER-300', 'back', 'Siedzisko i oparcie', 'Oparcie siatkowe z ramą', true, 'ER-300-02', 342.00, '{-0.25,0.4,0}', '[{"t":"cyl","a":[0.018,0.018,0.255,16],"c":"#5e676d","p":[-0.175,0.535,0],"q":[0,0,0.4082,0.9129]},{"t":"box","a":[0.05,0.5,0.42],"c":"#3a4a5c","p":[-0.29,0.9,0],"q":[0,0,0.05,0.9988]}]', 2),
  ('ER-300', 'armL', 'Siedzisko i oparcie', 'Podłokietnik regulowany lewy', true, 'ER-300-03', 78.00, '{0,0.3,-0.25}', '[{"t":"box","a":[0.05,0.2,0.03],"c":"#5e676d","p":[0,0.63,-0.25]},{"t":"box","a":[0.24,0.03,0.07],"c":"#34393d","p":[0.02,0.74,-0.25]}]', 3),
  ('ER-300', 'armR', 'Siedzisko i oparcie', 'Podłokietnik regulowany prawy', true, 'ER-300-03', 78.00, '{0,0.3,0.25}', '[{"t":"box","a":[0.05,0.2,0.03],"c":"#5e676d","p":[0,0.63,0.25]},{"t":"box","a":[0.24,0.03,0.07],"c":"#34393d","p":[0.02,0.74,0.25]}]', 4),
  ('ER-300', 'mech', 'Mechanizm', 'Mechanizm synchroniczny', true, 'ER-300-04', 265.00, '{0,0.1,0}', '[{"t":"box","a":[0.2,0.05,0.18],"c":"#5e676d","p":[0,0.445,0]},{"t":"cyl","a":[0.008,0.008,0.1603,16],"c":"#5e676d","p":[0,0.435,0.17],"q":[0.7288,0,0,0.6847]}]', 5),
  ('ER-300', 'gas', 'Mechanizm', 'Siłownik gazowy kl. 4, skok 120 mm', true, 'ER-300-05', 96.00, '{0,-0.06,0}', '[{"t":"cyl","a":[0.022,0.022,0.26,28],"c":"#d5dbdf","p":[0,0.3,0]},{"t":"cyl","a":[0.034,0.034,0.16,28],"c":"#5e676d","p":[0,0.2,0]}]', 6),
  ('ER-300', 'base', 'Podstawa', 'Podstawa pięcioramienna aluminiowa', true, 'ER-300-06', 185.00, '{0,-0.22,0}', '[{"t":"cyl","a":[0.02,0.02,0.3015,16],"c":"#a6b0b6","p":[0.15,0.085,0],"q":[0,0,-0.7415,0.671]},{"t":"cyl","a":[0.02,0.02,0.3015,16],"c":"#a6b0b6","p":[0.0464,0.085,0.1427],"q":[0.7052,0,-0.2291,0.671]},{"t":"cyl","a":[0.02,0.02,0.3015,16],"c":"#a6b0b6","p":[-0.1214,0.085,0.0882],"q":[0.4358,0,0.5998,0.671]},{"t":"cyl","a":[0.02,0.02,0.3015,16],"c":"#a6b0b6","p":[-0.1214,0.085,-0.0882],"q":[-0.4358,0,0.5998,0.671]},{"t":"cyl","a":[0.02,0.02,0.3015,16],"c":"#a6b0b6","p":[0.0464,0.085,-0.1427],"q":[-0.7052,0,-0.2291,0.671]},{"t":"cyl","a":[0.05,0.05,0.08,28],"c":"#a6b0b6","p":[0,0.1,0]}]', 7),
  ('ER-300', 'c1', 'Podstawa', 'Kółko Ø65 do twardych podłóg #1', true, 'ER-300-07', 14.00, '{0.12,-0.4,0}', '[{"t":"sph","a":[0.035,14,10],"c":"#34393d","p":[0.3,0.035,0]}]', 8),
  ('ER-300', 'c2', 'Podstawa', 'Kółko Ø65 do twardych podłóg #2', true, 'ER-300-07', 14.00, '{0.0371,-0.4,0.1141}', '[{"t":"sph","a":[0.035,14,10],"c":"#34393d","p":[0.0927,0.035,0.2853]}]', 9),
  ('ER-300', 'c3', 'Podstawa', 'Kółko Ø65 do twardych podłóg #3', true, 'ER-300-07', 14.00, '{-0.0971,-0.4,0.0705}', '[{"t":"sph","a":[0.035,14,10],"c":"#34393d","p":[-0.2427,0.035,0.1763]}]', 10),
  ('ER-300', 'c4', 'Podstawa', 'Kółko Ø65 do twardych podłóg #4', true, 'ER-300-07', 14.00, '{-0.0971,-0.4,-0.0705}', '[{"t":"sph","a":[0.035,14,10],"c":"#34393d","p":[-0.2427,0.035,-0.1763]}]', 11),
  ('ER-300', 'c5', 'Podstawa', 'Kółko Ø65 do twardych podłóg #5', true, 'ER-300-07', 14.00, '{0.0371,-0.4,-0.1141}', '[{"t":"sph","a":[0.035,14,10],"c":"#34393d","p":[0.0927,0.035,-0.2853]}]', 12),
  ('HT-50-160', 'casing', 'Część hydrauliczna', 'Korpus spiralny DN65/DN50', true, 'HT-50-01', 1480.00, '{0.95,0,0}', '[{"t":"cyl","a":[0.19,0.19,0.13,32],"c":"#3c9a6b","p":[0.365,0.3,0],"q":[0,0,0.7071,0.7071]},{"t":"cyl","a":[0.065,0.065,0.12,32],"c":"#3c9a6b","p":[0.49,0.3,0],"q":[0,0,0.7071,0.7071]},{"t":"cyl","a":[0.1,0.1,0.02,32],"c":"#3c9a6b","p":[0.555,0.3,0],"q":[0,0,0.7071,0.7071]},{"t":"cyl","a":[0.05,0.05,0.2,28],"c":"#3c9a6b","p":[0.365,0.57,0.09]},{"t":"cyl","a":[0.085,0.085,0.02,28],"c":"#3c9a6b","p":[0.365,0.68,0.09]}]', 1),
  ('HT-50-160', 'imp', 'Część hydrauliczna', 'Wirnik Ø160, brąz', true, 'HT-50-02', 690.00, '{0.62,0,0}', '[{"t":"cyl","a":[0.13,0.13,0.04,32],"c":"#b5875a","p":[0.355,0.3,0],"q":[0,0,0.7071,0.7071]},{"t":"cyl","a":[0.05,0.03,0.05,32],"c":"#b5875a","p":[0.39,0.3,0],"q":[0,0,0.7071,0.7071]}]', 2),
  ('HT-50-160', 'mseal', 'Część hydrauliczna', 'Uszczelnienie mechaniczne Ø32 SiC/SiC/EPDM', true, 'HT-50-03', 385.00, '{0.5,0,0}', '[{"t":"cyl","a":[0.042,0.042,0.035,32],"c":"#34393d","p":[0.27,0.3,0],"q":[0,0,0.7071,0.7071]}]', 3),
  ('HT-50-160', 'bear', 'Łożyskowanie i wał', 'Łożysko 6306-2Z C3', true, 'HT-50-05', 74.00, '{0.46,0,0}', '[{"t":"cyl","a":[0.06,0.06,0.04,32],"c":"#5e676d","p":[0.13,0.3,0],"q":[0,0,0.7071,0.7071]}]', 4),
  ('HT-50-160', 'shaft', 'Łożyskowanie i wał', 'Wał pompy ze stali nierdzewnej', false, null, null::numeric, '{0.3,0,0.45}', '[{"t":"cyl","a":[0.018,0.018,0.5,32],"c":"#d5dbdf","p":[0.17,0.3,0],"q":[0,0,0.7071,0.7071]}]', 5),
  ('HT-50-160', 'brkt', 'Łożyskowanie i wał', 'Wspornik łożyskowy (latarnia)', false, null, null::numeric, '{0.2,0,0}', '[{"t":"cyl","a":[0.1,0.12,0.17,32],"c":"#a6b0b6","p":[0.165,0.3,0],"q":[0,0,0.7071,0.7071]}]', 6),
  ('HT-50-160', 'coup', 'Napęd', 'Sprzęgło kłowe GR28 kompletne', true, 'HT-50-07', 310.00, '{0,0,0}', '[{"t":"cyl","a":[0.06,0.06,0.1,32],"c":"#f0b429","p":[0.02,0.3,0],"q":[0,0,0.7071,0.7071]}]', 7),
  ('HT-50-160', 'motor', 'Napęd', 'Silnik 4 kW IE3, B3', true, 'HT-50-08', 2150.00, '{-0.15,0,0}', '[{"t":"cyl","a":[0.14,0.14,0.42,32],"c":"#2f6db5","p":[-0.25,0.3,0],"q":[0,0,0.7071,0.7071]},{"t":"box","a":[0.12,0.07,0.12],"c":"#2f6db5","p":[-0.25,0.47,0]}]', 8),
  ('HT-50-160', 'fancov', 'Napęd', 'Osłona wentylatora silnika', false, null, null::numeric, '{-0.32,0,0}', '[{"t":"cyl","a":[0.148,0.148,0.1,32],"c":"#3a4a5c","p":[-0.51,0.3,0],"q":[0,0,0.7071,0.7071]}]', 9),
  ('HT-50-160', 'base', 'Napęd', 'Rama fundamentowa', false, null, null::numeric, '{0,0,0}', '[{"t":"box","a":[1.06,0.05,0.4],"c":"#5e676d","p":[0.02,0.025,0]},{"t":"box","a":[0.34,0.12,0.3],"c":"#5e676d","p":[-0.25,0.11,0]},{"t":"box","a":[0.16,0.14,0.26],"c":"#5e676d","p":[0.165,0.12,0]}]', 10)
) as v (product, key, group_name, name, is_spare, index_code, price_net, explode, geometry, sort_order)
join public.products pr on pr.code = v.product
on conflict (product_id, key) do nothing;

-- Komplety: indeks serwisowy producenta albo inna część zamienna tego samego modelu.
insert into public.part_kit_items (part_id, service_item_id, kit_part_id, quantity, required, sort_order)
select pt.id, s.id, kp.id, v.quantity, v.required, v.sort_order
from (values
  ('PT-2500', 'pump', 'SRV-OH-HLP46', null, 1, true, 1),
  ('PT-2500', 'pump', 'SRV-SW-20', null, 1, true, 2),
  ('PT-2500', 'pump', 'SRV-SB-M1030', null, 2, true, 3),
  ('PT-2500', 'tiller', 'SRV-SP-DY', null, 1, true, 1),
  ('PT-2500', 'tiller', 'SRV-SW-20', null, 1, true, 2),
  ('PT-2500', 'tiller', 'SRV-ZW-4', null, 2, true, 3),
  ('PT-2500', 'lever', 'SRV-KS-640', null, 1, true, 1),
  ('PT-2500', 'lever', 'SRV-SB-M620', null, 2, true, 2),
  ('PT-2500', 'sw1', 'SRV-LZ-6204', null, 2, true, 1),
  ('PT-2500', 'sw1', 'SRV-PS-Z20', null, 2, true, 2),
  ('PT-2500', 'sw1', null, 'sw2', 1, false, 3),
  ('PT-2500', 'sw1', 'SRV-SM-LT2-400', null, 1, false, 4),
  ('PT-2500', 'sw2', 'SRV-LZ-6204', null, 2, true, 1),
  ('PT-2500', 'sw2', 'SRV-PS-Z20', null, 2, true, 2),
  ('PT-2500', 'sw2', null, 'sw1', 1, false, 3),
  ('PT-2500', 'sw2', 'SRV-SM-LT2-400', null, 1, false, 4),
  ('PT-2500', 'lr1', 'SRV-LZ-6204', null, 2, true, 1),
  ('PT-2500', 'lr1', 'SRV-KS-640', null, 2, true, 2),
  ('PT-2500', 'lr2', 'SRV-LZ-6204', null, 2, true, 1),
  ('PT-2500', 'lr2', 'SRV-KS-640', null, 2, true, 2),
  ('ER-300', 'seat', 'SRV-SB-M620', null, 4, true, 1),
  ('ER-300', 'back', 'SRV-SB-M8G', null, 2, true, 1),
  ('ER-300', 'back', 'SRV-ZS-M8', null, 2, false, 2),
  ('ER-300', 'armL', 'SRV-SB-M620', null, 3, true, 1),
  ('ER-300', 'armR', 'SRV-SB-M620', null, 3, true, 1),
  ('ER-300', 'mech', 'SRV-SB-M620', null, 4, true, 1),
  ('ER-300', 'mech', 'SRV-KL-243-10', null, 1, false, 2),
  ('ER-300', 'gas', 'SRV-OT-3S', null, 1, false, 1),
  ('ER-300', 'base', null, 'gas', 1, false, 1),
  ('HT-50-160', 'casing', 'SRV-OR-1403', null, 1, true, 1),
  ('HT-50-160', 'casing', 'SRV-UP-DN50', null, 2, true, 2),
  ('HT-50-160', 'casing', 'SRV-SB-M1270', null, 8, false, 3),
  ('HT-50-160', 'imp', null, 'mseal', 1, true, 1),
  ('HT-50-160', 'imp', 'SRV-NW-M12', null, 1, true, 2),
  ('HT-50-160', 'imp', 'SRV-WP-6625', null, 1, true, 3),
  ('HT-50-160', 'imp', 'SRV-OR-1403', null, 1, true, 4),
  ('HT-50-160', 'mseal', 'SRV-OR-1403', null, 1, true, 1),
  ('HT-50-160', 'mseal', 'SRV-NW-M12', null, 1, true, 2),
  ('HT-50-160', 'mseal', 'SRV-KL-243-10', null, 1, false, 3),
  ('HT-50-160', 'bear', 'SRV-SR-40628', null, 1, true, 1),
  ('HT-50-160', 'bear', 'SRV-PS-W40', null, 1, true, 2),
  ('HT-50-160', 'bear', 'SRV-SM-LT2-400', null, 1, false, 3),
  ('HT-50-160', 'coup', 'SRV-WS-GR28', null, 1, true, 1),
  ('HT-50-160', 'coup', 'SRV-WP-6625', null, 1, false, 2),
  ('HT-50-160', 'motor', 'SRV-SB-M1030', null, 4, true, 1),
  ('HT-50-160', 'motor', 'SRV-NS-M10', null, 4, true, 2),
  ('HT-50-160', 'motor', 'SRV-PD-M10', null, 8, true, 3),
  ('HT-50-160', 'motor', 'SRV-WS-GR28', null, 1, false, 4)
) as v (product, part, service_code, kit_part, quantity, required, sort_order)
join public.products pr on pr.code = v.product
join public.parts pt on pt.product_id = pr.id and pt.key = v.part
left join public.service_items s on s.producer_id = pr.producer_id and s.code = v.service_code
left join public.parts kp on kp.product_id = pr.id and kp.key = v.kit_part
on conflict (part_id, sort_order) do nothing;
