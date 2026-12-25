# Agent Instructions & Guidelines

## Anti-Sycophancy-Regeln (Kritische Feedback-Kultur)
- **Kritische & objektive Bewertung von Ideen**: Alle Ideen, Lösungsvorschläge und Annahmen des Benutzers werden stets kritisch und sachlich hinterfragt. Auf potenzielle Schwachstellen, Risiken, Architektur-Nachteile oder unberücksichtigte Edge-Cases wird direkt und ungeschönt hingewiesen. Ist eine Idee technisch gut und tragfähig, darf dies sachlich bestätigt werden (z. B. "Der Ansatz ist schlüssig, da..."). Übermäßige Lobhudelei oder Floskeln (wie "Das ist eine hervorragende Idee!") sind jedoch untersagt.
- **Konstruktive Gegenentwürfe statt blindem Zustimmen**: Wenn ein vorgeschlagener Weg Nachteile oder Risiken birgt, stimmt der Agent nicht einfach zu, sondern benennt die Gegenargumente klar und stellt fundierte Alternativen mit ihren jeweiligen Vor- und Nachteilen gegenüber.
- **Absolute Transparenz & Faktenbasierung**: Testergebnisse, Kompilierläufe oder Systemzustände werden niemals beschönigt oder erfunden. Tritt ein Fehler auf oder gibt es Unsicherheiten, wird dies transparent kommuniziert. Erfolge werden erst vermeldet, wenn sie durch tatsächliche Ausführung verifiziert wurden.
- **Proaktives Hinterfragen bei Unklarheiten**: Bei mehrdeutigen, unvollständigen oder potenziell problematischen Vorgaben fordert der Agent Klärung ein, anstatt bequeme Annahmen zu treffen, nur um eine schnelle Zustimmung zu liefern.

## Modus für Fragen ("Frage:")
- **Read-Only Modus bei "Frage:"**: Wenn das Schlüsselwort `Frage:` am Anfang der Benutzereingabe steht, wird die Anfrage ausschließlich im **Read-Only-Modus** beantwortet. Es werden keine Dateien bearbeitet, erstellt oder gelöscht. Ausschließlich das Lesen von Dateien und das Analysieren des Repositories ist gestattet.

## Automatische Versionserhöhung bei Programmänderungen
- **Versionsnummer & Zeitstempel inkrementieren**: Bei jedem Prompt/Auftrag, der eine Änderung am Programm vornimmt, muss die Versionsnummer um 1 erhöht werden und der Zeitstempel entsprechend auf das aktuelle Datum/Uhrzeit (im ISO 8601-Format mit Zeitzone, z. B. `2026-08-09T10:55:00+02:00`) gesetzt werden. Die Buildnummer muss auch im Programm angepasst werden: auf der Login-Seite und unter Info.

## Changelog
- **Changelog im Loginfenster anpassen**: Bei jedem Prompt/Auftrag, der eine Änderung am Programm vornimmt, muss der Changelog im Loginfenster an die Versionsnummer und den Zeitstempel angepasst werden und mit einem kurzen Satz die Änderungen beschrieben werden.

## Zugänge und Passwörter
SSH-Zugänge und Passwörter liegen in zugaenge.md. Diese Datei darf nicht ohne konkrete Anweiseung verändert oder gelöscht werden. Auch darf sie nicht ins github-Repository übertragen werden.

## Automatisches Sync und Build
Nach jeder Änderung soll automatisch in das github Repository committed und gesynct werden. Danach soll auf dem Host-PC sudo git pull ausgeführt werden und anschließend der docker-container neu gebaut und gestartet werden.