/**
 * Chronologische Übersicht der letzten Änderungen für das Changelog-Overlay.
 * Kurze, prägnante Stichpunkte pro Build.
 */
export const CHANGELOG_ITEMS = [
  {
    build: 579,
    date: '25.12.2026',
    title: 'Fix: Notenschlüssel-Anzeige & Export für 14 und 15 NP',
    highlights: [
      'Anzeige- und Export-Bug bei Notenpunkten (Oberstufe) behoben: 14 NP und 15 NP zeigen nun ihre getrennten Punktintervalle statt eines zusammengefassten Bereichs.',
      'Bei Plateau-Schlüsseln rastet die obere Grenze für 15 NP nun exakt auf dem Plateau-Prozentwert (z. B. 95 %) statt 94,99 % ein.',
    ],
  },
  {
    build: 578,
    date: '25.12.2026',
    title: 'Fachpresets: Wochenstunden optional',
    highlights: [
      'Wochenstunden können in Fachpresets nun leer gelassen werden (`hours: null`), ohne dass automatisch 2 WStd. angezeigt oder gesetzt werden.',
      'Beim Anwenden eines Presets ohne Wochenstunden bleibt der bestehende Kurswert erhalten.',
    ],
  },
  {
    build: 577,
    date: '25.12.2026',
    title: 'Fix: Fachpresets speichern ohne Abmeldung',
    highlights: [
      'Fehler beim Speichern/Duplizieren von Fachpresets behoben: der Krypto-Session-Header wurde beim PUT-Aufruf durch falsches Spreaden von Headers verworfen (HTTP 423 → Abmeldung).',
    ],
  },
  {
    build: 576,
    date: '25.12.2026',
    title: 'Fachpresets: Bugfixes, Auswahl bei neuen Fächern & Komfortfunktionen',
    highlights: [
      'Fachpresets werden nun dauerhaft in der Datenbank (inkl. Backup/Werksreset) statt in einer temporären Datei gespeichert.',
      'Presets können jetzt auch direkt beim Anlegen neuer Fächer ausgewählt werden (inkl. Suchfeld ab 5 Presets und Scrollbar).',
      'Behebung mehrerer Logik-, Migrations- und Anzeige-Bugs (u. a. Notensystem-/Halbjahres-Migration, Erhalt von Klassenlehrer/Album, Gewichtung 0, points_half in Kursstufe, CSS/Dark-Mode).',
      'Neue Optionen: optionales Fachfeld für allgemeine Vorlagen, Duplizieren, Reihenfolge/A–Z-Sortierung sowie „Aktuelles Fach als Preset speichern“ für Admins.',
    ],
  },
  {
    build: 575,
    date: '09.12.2026',
    title: 'Eigener Notenschlüssel: Direkte Eingabe ohne Auto-Anpassung',
    highlights: [
      'Beim Erstellen/Bearbeiten eigener Notenschlüssel werden Min-/Max-Punkte und -Prozente ohne automatische Anpassung anderer Werte übernommen.',
      'Nach dem Leeren sind Punkte- und Prozentfelder solange ausgegraut, bis Referenz-Maximalpunkte eingetragen sind.',
    ],
  },
  {
    build: 574,
    date: '01.11.2026',
    title: 'Preset-Verwaltung für Administratoren',
    highlights: [
      'Neuer Menüpunkt „Presets“ im Hamburgermenü für Admins zwischen Benutzerverwaltung und Backup.',
      'Übersicht, Neuanlage, Bearbeitung und Löschung von Fachpresets inklusive Kursstufe, Notensystem, Gewichtung und Kursoptionen.',
    ],
  },
  {
    build: 573,
    date: '01.11.2026',
    title: 'Fachpresets in den allgemeinen Einstellungen',
    highlights: [
      'Neuer Button „Fachpresets“ unter Allgemeine Einstellungen zum schnellen Vorbelegen von Fächern.',
      'Erstes Fachpreset „Physik“ mit 2 Wochenstunden, 2:1 Gewichtung (Schriftlich:Mündlich) und aktiver GFS-Option.',
    ],
  },
  {
    build: 572,
    date: '01.11.2026',
    title: 'Neue & vorangelegte Notenbereiche inaktiv als Standard',
    highlights: [
      'Neu angelegte Klausuren, mündliche Noten und Tests (über den „+“-Button) sind nun standardmäßig inaktiv geschaltet.',
      'Vorangelegte Tests starten ebenfalls standardmäßig auf inaktiv und werden beim Einschalten der Test-Option nicht mehr ungefragt aktiviert.',
    ],
  },
  {
    build: 571,
    date: '01.11.2026',
    title: 'Schüler-Legende im Kompaktexport',
    highlights: [
      'Ergänzung einer kurzen Legende direkt bei jedem Schüler im kompakten Detail-Export (PDF und Excel).',
      'Übersichtliche Aufschlüsselung der Notenanzahl pro Kategorie (KA, Mdl., Tests, GFS/Ref., Proj.) mit zugehörigen Farbpunkten.',
    ],
  },
  {
    build: 570,
    date: '01.11.2026',
    title: 'Übersicht mit kompakten Details exportieren',
    highlights: [
      'Neues Export-Feature „Übersicht mit kompakten Details exportieren“ im Bereich Übersicht (PDF und Excel).',
      'Kompakte Darstellung mit maximal 8 Schülern pro DIN-A4-Seite (je 2 nebeneinander) mit Schülername, aktueller Gesamtnote und Notenverlauf.',
    ],
  },
  {
    build: 569,
    date: '01.11.2026',
    title: 'Referat-Gewichtung in BW & Hinweismeldung',
    highlights: [
      'Standardmäßige Wertung von Referaten wie mündlich und Tausch der Optionsreihenfolge in den erweiterten Gewichtungseinstellungen.',
      'Hinweismeldung beim Auswählen von „Referat wie Klausur werten“ mit Bestätigungsabfrage (Abbrechen / Ignorieren) sowie orangenem Achtung-Symbol.',
    ],
  },
  {
    build: 567,
    date: '30.10.2026',
    title: 'Changelog-Button im Login-Fenster',
    highlights: [
      'Neuer Button „Changelog“ oben rechts im Login-Fenster hinzugefügt.',
      'Kompaktes Overlay zur schnellen Einsicht der letzten Versionen und Neuerungen.',
    ],
  },
  {
    build: 566,
    date: '30.10.2026',
    title: 'Halbschritt-Punktesystem für Sport & Spezialkurse',
    highlights: [
      'Neues Notensystem „Punktesystem in 0,5er Schritten“ (points_half) für die Kursstufe.',
      'Automatische Vorbelegung bei Auswahl des Fachs „Sport“ in der Kursstufe.',
      'Präzise Berechnung mit Halbschritten und einheitliche Anzeige mit einer Dezimalstelle.',
      'Unterstützung in Notenübersichten, Charts sowie Excel- und PDF-Exporten.',
    ],
  },
  {
    build: 565,
    date: '30.10.2026',
    title: 'Scrollposition der Fächer-/Klassenleiste',
    highlights: [
      'Scrollposition der Sidebar bleibt beim Anklicken von Klassen/Fächern erhalten.',
      'Aktives Fach wird bei Bedarf sanft in den sichtbaren Bereich gescrollt.',
    ],
  },
  {
    build: 564,
    date: '28.10.2026',
    title: 'Build- & Syntax-Korrektur',
    highlights: [
      'Entfernung eines fehlerhaften Codefragments im Datenkontext zur Sicherung des Docker-Builds.',
    ],
  },
  {
    build: 563,
    date: '28.10.2026',
    title: 'Aufgabenfelder für Tests',
    highlights: [
      'Tests unterstützen nun beliebig viele Aufgabenfelder (A1, A2, ...) analog zu Klausuren.',
      'Automatische Summenbildung aus Teilaufgaben sowie individuelle Nachschreiber-Aufgabenfelder.',
      'Vollständige Integration in Tabellen-, Diagramm- und PDF-/Excel-Exporte.',
    ],
  },
  {
    build: 562,
    date: '28.10.2026',
    title: 'Notenschlüsselerstellung & Prozentgrenzen',
    highlights: [
      'Button „Leeren“ im Dialog für eigene Notenschlüssel zum Zurücksetzen aller Felder.',
      'Prozentgrenzen (Min/Max %) unterstützen nun zweistellige Dezimalwerte (z. B. 95,25 %).',
      'Optimierte Validierung und Exportdarstellung individueller Notenschlüssel.',
    ],
  },
  {
    build: 561,
    date: '12.10.2026',
    title: 'Layout-Feinschliff im PDF-Export',
    highlights: [
      'Optimierung von vertikalen Abständen und Rahmen im PDF-Tabellenexport.',
    ],
  },
  {
    build: 560,
    date: '12.10.2026',
    title: 'Textausrichtung im PDF-Export',
    highlights: [
      'Exakte Textpositionierung und saubere Ausrichtung der Kopfdaten im PDF-Export.',
    ],
  },
  {
    build: 559,
    date: '12.10.2026',
    title: 'Koordinaten-Anpassung im PDF-Export',
    highlights: [
      'Feinjustierung der Layout-Koordinaten für saubere Druckränder.',
    ],
  },
  {
    build: 558,
    date: '12.10.2026',
    title: 'Korrektur invertierter Textausgabe im PDF-Export',
    highlights: [
      'Behebung spiegelverkehrter / invertierter Textfragmente beim PDF-Export.',
    ],
  },
  {
    build: 557,
    date: '12.10.2026',
    title: 'Faltbare Schülernamensschilder (PDF)',
    highlights: [
      'Neuer PDF-Export für faltbare Tisch-Namensschilder aller Schülerinnen und Schüler.',
      'Beidseitig lesbare Faltvorlage mit Hilfslinien für den direkten Klassenzimmer-Einsatz.',
    ],
  },
  {
    build: 556,
    date: '06.10.2026',
    title: 'Sicherheits- & Krypto-Architektur',
    highlights: [
      'Backend-Verschlüsselungs-Middleware und Authentifizierungskontext modernisiert.',
      'Striktere Krypto-Validierung bei Sitzungsübergängen und API-Endpunkten.',
    ],
  },
  {
    build: 555,
    date: '22.09.2026',
    title: 'Schülerübersicht XLSX-Export bereinigt',
    highlights: [
      'Überflüssiges Übersichtsblatt im Schüler-Excel-Export entfernt für kompaktere Dateien.',
    ],
  },
  {
    build: 554,
    date: '22.09.2026',
    title: 'Notenverlaufs-Chart als Vektorgrafik (SVG)',
    highlights: [
      'SVG-Generator für den individuellen Notenverlauf der Schülerinnen und Schüler.',
      'Nahtlose Einbindung der Verlaufsdiagramme in Excel- und Druckberichte.',
    ],
  },
  {
    build: 553,
    date: '22.09.2026',
    title: 'Einzel-Schülerübersicht als XLSX',
    highlights: [
      'Detaillierter Excel-Export für einzelne Schüler inklusive aller Teilnoten und Durchschnitte.',
    ],
  },
  {
    build: 552,
    date: '22.09.2026',
    title: 'Detaillierter Schülerübersichts-PDF-Export',
    highlights: [
      'Umfassender PDF-Export aller Schülerdaten mit Notenaufstellung und Notizfeldern.',
    ],
  },
];
