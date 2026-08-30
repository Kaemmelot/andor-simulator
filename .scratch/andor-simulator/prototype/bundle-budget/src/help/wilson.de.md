# Warum jede Zahl ein Intervall hat

Die Siegchance wird nicht ausgerechnet, sondern **geschätzt**: der Simulator
spielt sehr viele Kämpfe und zählt, wie oft die Helden gewinnen. Zwei Läufe mit
denselben Einstellungen liefern deshalb leicht verschiedene Zahlen.

Das Intervall sagt, wie genau die Schätzung ist. Steht dort *62,4 % (61,4–63,4)*,
dann ist die wahre Chance mit 95 % Wahrscheinlichkeit in diesem Bereich. Mehr
Kämpfe machen das Intervall schmaler.

- **Erwartungswerte** — etwa der Durchschnitt eines Würfels — werden exakt
  berechnet und haben deshalb **kein** Intervall.
- **Schätzungen** stammen aus simulierten Kämpfen und haben **immer** eines.

Das Vorhandensein des Intervalls ist also der Hinweis darauf, welche Art von Zahl
man vor sich hat.

Der Startwert bleibt zwischen zwei automatischen Läufen gleich. Zwei
Einstellungen lassen sich dadurch direkt vergleichen: der Unterschied zwischen
den Zahlen kommt dann wirklich von der Änderung und nicht vom Zufall.
