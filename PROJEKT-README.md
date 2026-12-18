# Rocket Lab und die Raumfahrtbranche: Prognose des nächsten Tagesreturns

Livio Prosdocimo und Elias Bertschinger, Time Series Analysis Challenge, FHNW, HS 2026

**Forschungsfrage:** Verbessern die Returns anderer Raumfahrtaktien die Prognose des nächsten Log-Returns von Rocket Lab (RKLB) gegenüber RKLB und dem Gesamtmarkt?

Wir vergleichen zwei Eingabevarianten mit denselben Modellen:

| Variante | Titel |
|---|---|
| Market | RKLB, SPY, QQQ |
| Market + Space | zusätzlich RDW, PL, LUNR, ASTS |

**Ergebnis:** Nein. Im Testzeitraum (31.12.2025 bis 30.09.2026, 188 Handelstage) ist Market + Space bei keinem Modell signifikant besser als Market (Diebold-Mariano-Test, sechs Vergleiche, alle p ≥ 0.34, ergänzend Clark-West-Test, alle p ≥ 0.10). Kein Modell ist signifikant besser als die Baseline Zero Return, und bei der Richtung liegen fast alle Läufe im Bereich von Raten.

![Fehler aller Modelle relativ zu Zero Return](results/figures/mae_vs_zero.png)

Der Blogbeitrag für ein breites Publikum liegt als statische Seite in [`blog/`](blog/). Öffne `blog/index.html` direkt im Browser.

## Notebook

Die ganze Analyse steht ausgeführt in [`notebooks/rklb_space_forecasting.ipynb`](notebooks/rklb_space_forecasting.ipynb). Das Notebook trainiert alle Modelle selbst: Die Abschnitte 6 bis 9 rechnen die Walk-forward-Prognosen im Entwicklungszeitraum, Abschnitt 11 die im Testzeitraum. Die Prognosen speichert es in `results/predictions/`.

| Abschnitt | Inhalt |
|---|---|
| 1–2 | Forschungsfrage, Vorgehen und Einstellungen |
| 3 | Datenquelle, Datenqualität, Analysebeginn nach der Fusion von Intuitive Machines, Returns aller Titel, grösste Tagesbewegungen, Aufteilung |
| 4 | Verteilung, Stationarität mit gleitenden Kennzahlen und ADF/KPSS, ACF/PACF und Ljung-Box, Korrelation, Kreuzkorrelation, Granger-Tests |
| 5–9 | Walk-forward, Metriken, Baselines, VAR, XGBoost mit Wahl der Einstellungen, Moirai |
| 10 | Ergebnisse im Entwicklungszeitraum, Vergleich von Moving-Fenstern mit 21 bis 126 Tagen |
| 11 | finaler Test, Diebold-Mariano mit Holm-Korrektur, Clark-West-Test, Tests gegen Zero Return, Verlauf über die Zeit, Extremtage, Richtung |
| 12–13 | Diskussion, Abweichungen vom Proposal und Fazit |

## Methode in Kürze

- **Daten:** tägliche bereinigte Schlusskurse (Adj Close) von Yahoo Finance, Close-to-Close-Log-Returns ab 15. Februar 2023 (909 Handelstage). Vorher gehörten die LUNR-Kurse zur SPAC-Hülle Inflection Point. Die verwendeten Rohdaten liegen in `data/raw/`.
- **Aufteilung:** Entwicklung bis 30.12.2025 (721 Tage, davon 595 Prognosetage), Test ab 31.12.2025 (188 Tage). Modelle, Fenster und Einstellungen standen fest, bevor wir den Test ausgewertet haben.
- **Walk-forward:** Jedes Modell wird für jeden Prognosetag neu trainiert und sieht nur Daten vor diesem Tag. Fenster: Expanding (ganze Historie) und Moving (letzte 42 Handelstage). Die ersten 126 Tage dienen nur als Starthistorie.
- **Modelle:** Zero Return, Majority Direction, VAR (Ordnung 0 oder 1 per AIC), XGBoost auf Lag-1-Returns, Moirai 1.1-R small (zero-shot, Median aus 1000 Stichproben).
- **Metriken:** MAE (Hauptmetrik), RMSE, Directional Accuracy, Balanced Accuracy, Macro F1.
- **Test der Forschungsfrage:** Diebold-Mariano-Test auf den absoluten Fehlern mit Newey-West-Standardfehler, Holm-Korrektur über die sechs Vergleiche (3 Modelle × 2 Fenster). Ergänzend der Clark-West-Test für verschachtelte Modelle und Diebold-Mariano-Tests jedes Laufs gegen Zero Return.

## Abweichungen vom Proposal

Das ursprüngliche Proposal liegt unter [`docs/proposal.pdf`](docs/proposal.pdf).

| Proposal | Umsetzung | Grund |
|---|---|---|
| Daten von QuantConnect | Yahoo Finance über `yfinance` | Der Export von QuantConnect-Daten für die lokale Auswertung ist lizenzpflichtig. |
| OHLC und Volumen als Daten | nur bereinigte Schlusskurse | Das Ziel ist der Close-to-Close-Return, die Modelle verwenden nur Returns. |
| 60/20/20-Split in Training, Validierung und Test | Walk-forward im Entwicklungszeitraum, letzte 20 % als Test | Mit täglichem Neutraining wird jeder Tag einmal prognostiziert. Die XGBoost-Einstellungen werden auf den Entwicklungsprognosen bis 15.05.2025 gewählt. |
| kein Startdatum festgelegt | Analyse ab 15. Februar 2023 | Vorher gehörten die LUNR-Kurse zur SPAC-Hülle und nicht zu einer Raumfahrtfirma. |
| optionaler QuantConnect-Backtest | nicht umgesetzt | Kein Modell ist besser als die Baselines, eine Handelsstrategie darauf wäre nicht sinnvoll. |
| MAE, RMSE, Directional Accuracy, Macro F1 | zusätzlich Balanced Accuracy, Diebold-Mariano- und Clark-West-Test, Holm-Korrektur und Vergleich von zwei Fenstern | um die Forschungsfrage statistisch zu prüfen |

## Installation

Benötigt wird Python 3.11, weil `uni2ts` (Moirai) nur ältere Versionen von numpy, pandas und torch unterstützt.

```bash
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install -e .
```

## Ausführen

```bash
# Notebook ausführen: trainiert alle Modelle und erzeugt Prognosen, Tabellen und Abbildungen.
# Die Rohdaten in data/raw/ lädt es nur neu herunter, wenn man in Abschnitt 3.1 DOWNLOAD = True setzt.
jupyter nbconvert --to notebook --execute --inplace notebooks/rklb_space_forecasting.ipynb

# HTML-Fassung des Notebooks für den Browser, auf die der Blog verlinkt
jupyter nbconvert --to html notebooks/rklb_space_forecasting.ipynb

# Tests
pytest

# Nur nötig, wenn sich Prognosen oder Rohdaten geändert haben: Daten für die Grafiken des Blogs neu erzeugen
python blog/scripts/build_data.py
```

Beim ersten Lauf von Moirai werden die Gewichte (rund 55 MB) von Hugging Face geladen. Die Prognoseläufe selbst dauern zusammen etwa eine Minute. Ein ganzer Durchlauf des Notebooks mit der XGBoost-Auswahl und dem Fenstervergleich dauert auf einem Laptop rund drei Minuten.

## Blogbeitrag ansehen

Der Blogbeitrag ist eine statische Seite und braucht weder Server noch Internet. Am einfachsten öffnet man die Datei `blog/index.html` per Doppelklick im Browser oder im Terminal:

```bash
open blog/index.html        # macOS
start blog\index.html       # Windows
xdg-open blog/index.html    # Linux
```

Der Ordner `blog/assets/` muss dabei neben `index.html` liegen, weil dort Stil, Skript und Daten der Grafiken stehen. Wer die Seite lieber über einen lokalen Server ansieht:

```bash
cd blog && python -m http.server 8000    # danach http://localhost:8000 öffnen
```

## Struktur

```text
data/raw/           Rohdaten von Yahoo Finance (CSV)
docs/proposal.pdf   ursprüngliches Proposal
notebooks/          ausgeführtes Analyse-Notebook und dieselbe Fassung als HTML
presentation/       Folien der Präsentation (PDF und PowerPoint)
results/            Prognosen, XGBoost-Auswahl, Vergleich der Fensterlängen, Laufzeiten und Abbildungen
src/rklb/           Daten, Tests der EDA, Walk-forward, Modelle, Ausführung der Läufe, Evaluation, Grafiken
tests/              Unit-Tests für Returns, Zeitgrenzen, Modelle, Läufe, Moirai, Metriken, Tests und Grafiken
blog/               Blogbeitrag (statische Seite, Grafiken in JavaScript)
```
