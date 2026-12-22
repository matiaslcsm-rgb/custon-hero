# Bitácora

Lo que hace cada sesión de trabajo, con fecha. Lo más nuevo va al final.

## 2026-11-11 (miércoles) · tarea diaria

**Qué quedó hecho** (todo en la rama `final-version`, subido a GitHub):
- **Los 7 rivales de la IA.** Ahora la partida es de 8: vos y 7 rivales, cada uno con su arena, que se juega de
  verdad aunque no se vea. Eligen habilidades, suben de nivel, compran y pelean solos, cada uno con su personalidad.
  Las rondas van juntas para los 8. Arriba a la izquierda hay una tabla con todos; con un clic ves qué tiene cada uno.
- **Duelos y apuestas.** Desde la ronda 2 hay un duelo por ronda entre dos jugadores. Si te toca, lo jugás vos. Si
  no, apostás en el panel de arriba a la derecha (50, un cuarto o la mitad de tu oro) y después ves cuánto cobraste.
- **Final de partida.** Cada uno arranca con 2 Aegis (vidas). Al final, con 3 o menos jugadores, perder un duelo
  cuesta un Aegis o una marca de maldición. Al caer o al ganar, una pantalla muestra el orden de los 8 y de dónde
  salió tu oro.
- **Banco de partidas** (a medias): `banco.html` y `node tools/bench.js` juegan partidas solas y miden el balance.
- Se aplicó la decisión D2: ahora el draft ofrece 8 habilidades por elección.
- Pruebas: de 57 a 84, todas bien en la consola y en el navegador ("✅ 84/84 pruebas").

**Qué no pude verificar o quedó pendiente:**
- Probé el juego en el navegador, pero con el panel oculto la animación casi no avanzaba: hice correr la partida
  desde la página y miré capturas. No lo jugué a velocidad normal con el mouse de punta a punta.
- Con los creeps de relleno de hoy las partidas no terminan solas: en 6 partidas de prueba hasta la ronda 30 no cayó
  casi nadie. Por eso el banco no está tildado: falta armar las oleadas de D5 y calibrarlas con el banco.
- No se pudo releer el historial del mod de 2021 en adelante: Steam sigue respondiendo "demasiadas consultas".
- La publicación (jugar desde un enlace) queda para hacerla con vos: esta tarea no publica nada.

**Decisiones que necesitás tomar** (están en `docs/PLAN.md`, "Decisiones abiertas"):
- **Nueva:** cuánta ventaja da revivir con Aegis. El mod no lo dice. Hoy: la mitad de daño recibido y 50% más de daño
  hecho durante 5 segundos (recomendada, ajustable con el banco).
- Siguen abiertas las de antes (nombre, imágenes, estilo, tecla para subir de nivel, definitivas en el draft, etc.).

**Uso:** al empezar, 1% del límite de 5 horas (41% del semanal); al terminar, 25% (44% del semanal).

**Por qué frené:** hoy es miércoles y el tope es 30%. Lo que sigue, armar las oleadas de D5 y calibrarlas con el
banco, es un trabajo grande que no entraba sin dejarlo a medias.

## 2026-11-11 (miércoles, más tarde) · sesión con el usuario

**Qué quedó hecho:**
- **Oleadas de verdad (D5).** 9 tipos de creep con nombres propios: Kóbold, Arpía, Lobo, Centauro, Troll, Bicho
  explosivo, Araña, y los pesados Gólem y Ogro. Cada ronda tiene su oleada fija, igual para los 8, con una oleada
  pesada cada 5 rondas. En la pausa se anuncia la próxima debajo del título.
- A los 50 segundos los creeps se enfurecen, como en el mod.
- El premio de ronda ahora depende del puesto: el que termina primero cobra más.
- **Las partidas terminan solas.** Calibré el crecimiento de los creeps con el banco: en 12 partidas de prueba
  terminaron entre las rondas 49 y 72, con promedio 60 (la meta era 55-65).
- **Decisiones tuyas anotadas:** la ventaja al revivir con Aegis queda como estaba (mitad de daño recibido y 50%
  más de daño hecho, 5 segundos), y en la recta final, perder un duelo sin Aegis y con las 3 marcas te deja afuera.
- Banco de partidas tildado. Pruebas: 90, todas bien.

**Qué no pude verificar:** no jugué una partida entera con el mouse; la probé haciéndola avanzar desde la página y
mirando capturas.

**Banco de 24 partidas (con las oleadas nuevas):**
- Las 24 terminaron solas, en la ronda 60,5 en promedio.
- El oro sale de: rondas 50%, duelos 23%, creeps 19% y apuestas 7,5%.
- El favorito ganó el 71% de los 1.429 duelos (la meta era menos de 75%).
- **Hallazgo importante:** los héroes de inteligencia (Crystal Maiden, Zeus, Skywrath Mage) y Ogre Magi no ganaron
  ninguna partida, y Luna, Sven y Phantom Assassin ganan entre el 30% y el 37% (lo esperado es 12,5%). Las
  habilidades que más ganan son las que mejoran el ataque (Lightning Hands, Coup de Grace, Headshot, Poison Attack).
  Ninguna llegó todavía a la alarma "gana sola", pero el estilo "mago" de la IA está claramente en desventaja: es lo
  primero a mirar en el balance.

## 2026-11-17 (lunes) · sesión con el usuario

**Qué quedó hecho** (en la rama `final-version`, subido a GitHub):
- **Tus 4 decisiones de la etapa 4**, todas las recomendadas, anotadas en `docs/PLAN.md`.
- **Libros.** En la tienda: Reentrenamiento (2.900, elegís qué habilidad cambiar), Página rota (1.200, una al azar)
  y Libro Parangón (13.000, una sexta habilidad). La nueva entra con el nivel de la vieja. Libros gratis para los
  tres últimos al terminar las rondas 10, 20, 30 y 40, y Roshan da un libro a quien ya tiene 2 Aegis.
- **Ítems neutrales.** Después de las rondas 10, 20, 30, 40 y 50 elegís uno entre 3 del nivel que toca. Van en su
  propio casillero (tecla G). Hay 20 de los 49 de Dota.
- **Aghanim.** Cetro (4.200) y fragmento (1.400) en la tienda, con 8 mejoras de habilidades del lote, entre ellas
  Unrefined Fireblast para el que tenga Fireblast.
- La IA usa todo esto: elige neutrales, usa libros y compra el fragmento, el cetro y el Parangón.
- La tienda pasó a 6 columnas para que entren los libros y el Aghanim.
- Pruebas: de 97 a 115, todas bien.

**Qué no pude verificar:** no jugué una partida entera con el mouse; probé las pantallas nuevas en el navegador
haciendo avanzar la partida desde la página y mirando capturas.

**Banco de 6 partidas al final:** todas terminaron solas, en la ronda 55,5 en promedio. Ganó por primera vez un
héroe de inteligencia (Crystal Maiden). A vigilar: muchas eliminaciones en el Roshan de la ronda 50 (16 de 42).

**Quedó pendiente:** las mejoras de Aghanim cuyos números no están en los datos (lista en el PLAN), y pasar la rama
`final-version` a `main`.

**Uso:** al empezar, 2% del límite de 5 horas; al terminar, 38%.

## 2026-12-22 (martes) · sesión con el usuario

**Qué quedó hecho** (en la rama `final-version`, subido a GitHub):
- **Error que congelaba la partida, arreglado.** Si un libro cambiaba una habilidad justo cuando el héroe estaba por
  usarla, el juego se rompía. Ahora esa orden se cancela. También se cubrió el caso parecido de vender el cetro con
  Unrefined Fireblast pendiente o apuntando.
- **La tarea diaria ya no se traba por cambios sin guardar.** Del 13 de noviembre al 21 de diciembre no avanzó por un
  número de Roshan sin guardar (hoy quedó guardado: crece 8% por aparición en vez de 15%). Desde ahora trabaja en su
  propia copia, en la rama `tarea-diaria`, y pasa lo terminado a `final-version`. Si algo la frena, lo avisa con una
  pregunta concreta.
- Pruebas: de 115 a 117, todas bien.

**Banco de 29 partidas con el Roshan nuevo (antes del arreglo):** ronda 60,5 en promedio (con 15% daba 55,1). A
vigilar: los héroes de inteligencia ganaron el 1% de las veces y los de agilidad el 27% (se espera 12,5%), y la mitad
de los eliminados cae en rondas de Roshan.

**Quedó pendiente:** de las decisiones ya tomadas, no están hechas la inmunidad de 1 segundo después de un
aturdimiento (D4) ni el botón de velocidad ×2 (D1), y no figuran como ítems en el plan.

## 2026-12-22 (martes, más tarde) · sesión con el usuario: Custon Hero

**Qué quedó hecho** (en la rama `custon-hero`):
- **El juego pasó a llamarse Custon Hero** y es nuestra versión: nombres y textos propios, partidas de unas 30 rondas,
  tienda más chica, menos libros y sin marcas de maldición. Cada cambio con su porqué, en `PLAN.md` ("Nuestra versión").
- **La Expedición**, el modo solitario tipo roguelike (`js/run.js`), con un menú para elegir modo.
- **Los tres pendientes del plan:** inmunidad después de un aturdimiento, velocidad ×2 (botón o tecla M) y magos.
- Pruebas: de 117 a 134, todas bien. Corren en paralelo (`node tools/run-tests.js`), igual que el banco.

**Banco de 36 partidas:** terminan en la ronda 31,6 en promedio (antes 60,6). Inteligencia pasó de 0% a 8,7%. Siguen
flojos los de fuerza (3,8%) y Lunera gana demasiado (39%). En 60 expediciones, la IA ganó 19.

**Qué no pude verificar:** no jugué ninguna partida entera con el mouse. Probé las pantallas de los dos modos en el
navegador haciendo avanzar la partida desde la página, sin errores.

## 2026-12-22 (martes, noche) · sesión con el usuario: personajes animados

**Qué quedó hecho** (en la rama `custon-hero`):
- **Figuras propias y animadas** para los 10 héroes y los 9 bichos más El Patrón, con efectos para golpes, críticos,
  habilidades, áreas y muertes. Campo con bosque, y otro fondo para los duelos.
- **Cámara** que acompaña al héroe en los bordes. Se puede hacer clic en todo el cuerpo de un enemigo, no solo en los pies.
- Galería en `figuras.html`. Preparado para el 3D (ver `PLAN.md`, "Camino al 3D").
- Pruebas: de 134 a 140, todas bien.

**Qué no pude verificar:** no jugué una partida entera con el mouse; miré escenas de los dos modos en el navegador.

## 2026-12-22 (martes, última) · sesión con el usuario: jefes, sonido y héroes nuevos

El usuario pidió seguir avanzando. **Qué quedó hecho** (en la rama `custon-hero`; el porqué de cada cosa, en `PLAN.md`,
"Tercera tanda de cambios"):
- Cinco jefes distintos con ataques que se avisan en el piso y se esquivan.
- Catorce héroes nuevos con 56 habilidades: van 24 héroes y 99 habilidades. Todos con mejoras de cetro y fragmento.
- En la Expedición, encuentros con decisiones, guardado entre rondas y resumen final. Pausa en los dos modos.
- Íconos en toda la interfaz, sonido hecho por código, consejos de primera partida y el Tónico en la tienda.
- En la Expedición, reliquias después de cada jefe y niveles de peligro que se abren ganando.
- Los rivales banean variado. Los de estilo mixto compran mejor y mantienen distancia.
- Arreglado: zonas que se perdían al nacer mientras otra terminaba; botones de baneo mal dibujados; textos encimados.
- El motor corre el doble de rápido: el banco de 40 partidas pasó de 7 minutos a poco más de 1.
- Cada héroe nace con un don propio, y cada habilidad muestra sus números nivel por nivel.
- Cada etapa pasa en un paisaje distinto. Tres enemigos nuevos para las rondas tardías. Corona en los héroes con los que ya terminaste la Expedición.
- Arreglado: una partida se podía cortar si una habilidad canalizada daba el último golpe de un duelo.
- A pedido del usuario, pantalla despejada: todo en una franja debajo de la arena; el resto se abre a pedido.
- Se elige la fuerza de los rivales en la Partida de 8.
- A pedido del usuario: menú de controles, habilidades e ítems que se arrastran, contador con miniaturas y panel de duelos que se pliega.
- Contras: 9 ítems propios y una presa para cada héroe, para poder frenar cualquier combinación.
- Pruebas: de 140 a 203, todas bien.

**Banco final, 32 partidas:** terminan en la ronda 29,6 en promedio. Puesto promedio: fuerza 4,3, agilidad 4,5,
inteligencia 4,9 (lo parejo es 4,5). En la Expedición la computadora gana 25 de 48 en peligro 0; antes de las contras,
8 de 64 en el 3 y 4 de 64 en el 5.

**A vigilar:** cada héroe jugó unas 10 a 20 partidas por banco, poco para juzgarlo solo. Los que más veces quedaron abajo:
La Matrera, Retumbo y Quirquincho.

**Qué no pude verificar:** el sonido se midió pero nadie lo escuchó. Un jugador automático, con mouse y teclado de verdad,
jugó partidas enteras de los dos modos sin errores; falta que las juegue una persona.
