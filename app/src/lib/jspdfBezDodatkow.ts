// Zamiennik bibliotek, które jsPDF wczytuje tylko dla funkcji html() i rysunków SVG (html2canvas, dompurify, canvg).
// PartPark tych funkcji nie używa, więc paczka strony ich nie zawiera. Gdyby jsPDF jednak po nie sięgnął,
// wczytanie kończy się błędem zamiast pobrania obcego kodu.
throw new Error('Ta funkcja biblioteki jsPDF nie jest dostępna w PartPark.')
