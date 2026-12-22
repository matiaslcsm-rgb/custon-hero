# Custon Hero

Juego propio, en 2D y para navegador, con la esencia del mod *Custom Hero Chaos* de Dota 2: armás tu héroe con
habilidades de cualquiera. Dos modos: la **Partida de 8** (vos + 7 de la IA, cada uno en su arena contra oleadas, con
jefes, duelos y apuestas; gana el último que queda) y la **Expedición** (vos solo, tipo roguelike, 30 rondas).

## Antes de tocar nada
- Leé `docs/PLAN.md`: las etapas, qué está hecho y las decisiones abiertas.
- Las reglas del mod original están en `docs/REFERENCIA-CHC.md` (sirve de inspiración, no de regla).

## Reglas de la casa
- **Nuestra versión (decisión del usuario, 2026-12-22).** Se cuida la esencia del mod, no se lo copia: si algo complica
  y no suma, se saca o se simplifica. Cada cambio se anota en `docs/PLAN.md` con su porqué.
- **Nombres propios.** Lo que se ve en pantalla sale de `data/names.json`, nunca los nombres de Dota. Las claves
  internas (`sven_storm_bolt`) siguen siendo las de los datos.
- **Proyecto limpio y aparte.** No se copia código de `mattbox/match` ni de `mattbox/custom-hero-chaos`. Si algo de ahí
  sirve, se reescribe acá, chico y sin arrastrar lo que no hace falta.
- **La arena queda libre (decisión del usuario, 2026-12-22).** Mientras se pelea, nada de recuadros encima: lo necesario va en
  la franja de abajo (`STRIP` en `js/render.js`) y el resto se abre a pedido.
- **El rumbo (decisión del usuario, 2026-12-22): un juego terminado, como producto.** Lo divertido es adivinar apuestas, armar
  combinaciones fuertes y poder frenarlas. Antes que sumar muchos héroes: que cada héroe y cada partida sean únicos, que se
  contrarresten entre sí (`js/counters.js`) y pulir lo que hay. Toda combinación fuerte nueva trae su respuesta.
- **2D**, JavaScript puro con `<script>` clásicos (el orden está en `index.html`), sin build.
- **Nuestros números** sobre los de Dota van en `data/batch1.json` (`tuning` y `abilityTuning`); los jefes, en
  `data/waves.json`. Así `data/dota/` queda como referencia, sin tocar.
- **Los datos mandan.** Héroes, habilidades e ítems viven en `data/` como datos; el motor los lee. Las habilidades se
  arman con piezas reutilizables y solo las raras llevan código propio.
- Código, comentarios y commits en inglés. Interfaz y documentos en español rioplatense. El usuario no es programador.
- Toda mecánica nueva lleva su prueba. El balance se mide con partidas simuladas, no a ojo.
- Lo que decide el usuario se marca "(decisión)" con 2-3 opciones y una recomendada.
