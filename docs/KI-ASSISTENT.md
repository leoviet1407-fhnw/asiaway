# Dienstplan mit Claude oder ChatGPT

Jede Person verbindet ihr eigenes Claude- oder ChatGPT-Konto mit AsiaWay Staff.
Der Assistent meldet sich mit **Ihrem eigenen App-Login** an und hat genau Ihre Rechte:

- **Mitarbeiter:** eigene Schichten, Stunden und Ferien lesen, Ferien und Schichtänderungen anfragen.
- **Leitung (Planer):** zusätzlich Team und Wochenpläne lesen, Lücken finden, Vorschlag erstellen,
  Schichten in **Entwürfen** eintragen, ändern und löschen.
- **Veröffentlichen geht nur in der App.** Veröffentlichte Wochen kann der Assistent nicht ändern.

Adresse des Connectors: **https://asiaway-six.vercel.app/api/mcp**

## Claude (Pro, Max, Team)

1. claude.ai → **Einstellungen → Connectors → Custom connector hinzufügen**.
2. Name: `AsiaWay Staff`, URL: `https://asiaway-six.vercel.app/api/mcp` → **Hinzufügen**.
3. **Verbinden** klicken → AsiaWay-Login → **Erlauben**.
4. Im Chat über das Werkzeug-Symbol „AsiaWay Staff“ einschalten.

Bei Team/Enterprise fügt ein Admin den Connector einmal für alle hinzu; jede Person klickt danach nur noch **Verbinden**.

## ChatGPT (Business, Enterprise)

Eigene Connectors gibt es bei ChatGPT vor allem in Business-/Enterprise-Arbeitsbereichen; bei Plus/Pro ist es je nach Stand nicht möglich.

1. Ein Admin: **Arbeitsbereich-Einstellungen → Apps → Erstellen**, Name `AsiaWay Staff`, URL `https://asiaway-six.vercel.app/api/mcp`, Authentifizierung **OAuth** → veröffentlichen.
2. Jede Person: die App in der Liste wählen → **Verbinden** → AsiaWay-Login → **Erlauben**.

(Die Menünamen ändern sich bei ChatGPT öfter; gesucht ist ein eigener MCP-Connector mit OAuth.)

## Beispiele

- „Wann arbeite ich nächste Woche?“
- „Wie viele Ferientage habe ich noch? Frag Ferien vom 3. bis 7. Februar an.“
- Leitung: „Erstelle einen Vorschlag für Winterthur, Woche ab 4. Januar, und zeig mir die Lücken.“
- Leitung: „Trag Ivy am Samstag in Oerlikon 10:30–14:30 an der Theke ein.“

## Trennen

App → **Mehr → KI-Assistent → Alle Assistenten trennen**. Der Zugang endet sofort.
Auch nach einer Passwortänderung oder wenn ein Login abgeschaltet wird, hat der Assistent sofort keinen Zugang mehr.
