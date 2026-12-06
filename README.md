# Casa Burbuja · prototipo jugable

Maqueta web de un simulador de vida con construcción de casas. Estética original inspirada en los simuladores 3D de la era PS2 y en el estilo Y2K. No usa recursos, nombres ni interfaz de otros juegos. Todo el arte son placeholders procedurales hechos en código.

## Cómo abrirlo

Necesitas Node.js (sin dependencias ni conexión a internet; Three.js r149 va incluido en `vendor/`).

```
cd casa-burbuja
node serve.js
```

Abre http://localhost:8123. En el iPhone, ábrelo desde el enlace publicado en claude.ai, o sirve la carpeta en tu red local y añádela a la pantalla de inicio desde Safari. También funciona con doble clic en `index.html` en la mayoría de navegadores, porque no usa módulos ES.

Pruebas de reglas (sin navegador): `node tests/logic.test.js`

## Controles

| Acción | Cómo |
|---|---|
| Seleccionar personaje | Clic sobre él o en su ficha (abajo a la izquierda) |
| Ver las interacciones de un objeto | Clic en el objeto (Modo Vivir): muestra el efecto esperado y la duración, o por qué no se puede |
| Orden rápida | Botones Dormir / Comer / Ducharse / Conversar / Divertirse; al pasar el cursor explica qué pasará |
| Tiempo | ❚❚ ▶ ▶▶ ▶▶▶ (Espacio, 1, 2, 3); `+1′` avanza un minuto (Mayús: 10) |
| Construir / Vivir | Botones superiores o tecla B. Al construir, el tiempo se pausa; al salir se guarda |
| Colocar mueble | Elige en el catálogo → fantasma verde o rojo → clic para comprar. R gira, Esc o clic derecho cancela |
| Editar mueble | Herramienta Seleccionar → clic → Mover, Girar, Vender (Supr) o Eliminar |
| Habitación | Herramienta Habitación → arrastra → Confirmar. Clic en una habitación: suelo, pared, ampliar o achicar por lado, borrar |
| Puerta o ventana | Herramienta → pasa el cursor por una pared (verde = válido) → clic. Clic sobre una existente la quita |
| Cámara | Arrastrar = desplazar, rueda o ＋/－ = zoom, ⟲ ⟳ (Q/E) = girar, paredes recortadas / altas / bajas, vista superior |
| Ajustes ⚙ | Calidad gráfica, panel de depuración, colocación del hogar (simula AR), pesos de autonomía, exportar, importar y nueva partida |

## Arquitectura

```
data.js    Datos: configuración, necesidades, acciones, rasgos, catálogo y hogar inicial
house.js   Construcción: cuadrícula, habitaciones, paredes derivadas, aberturas, objetos, dinero y validación
sim.js     Vida: reloj por pasos, necesidades, acciones, reservas, rutas A*, autonomía, ánimo y relaciones
render.js  Presentación 3D: dibuja los datos y anima; nunca cambia reglas
models.js  Modelos y texturas procedurales (placeholders sustituibles)
main.js    Controlador: modos, herramientas, entrada, interfaz y guardado
```

- **House** no conoce a los personajes. **Simulation** solo *consulta* House (`walkable`, `passable`, `objSpots`, `canPlace`) y guarda sus propias reservas. **View** lee los dos y no decide nada.
- **Cuadrícula:** origen en la celda (0,0) al noroeste, +x = este, +z = sur, 1 celda = 1 m, terreno de 18×14.
- **Mundo:** `houseRoot` aplica la transformación de colocación (mover, girar, escalar). Dentro, `local = (gx − W/2, y, gz − D/2)`. La simulación nunca ve coordenadas del mundo, así que mover o escalar el hogar no altera rutas ni posiciones lógicas.
- **Paredes:** no se guardan. Se derivan cada vez: hay pared en un borde si las celdas a cada lado pertenecen a habitaciones distintas o a exterior. Entre dos habitaciones contiguas sale un único segmento compartido. Las puertas y ventanas se guardan con la clave del segmento (`h,x,z` / `v,x,z`) y desaparecen, con reembolso, si su segmento deja de ser pared.

### Flujos principales

1. **Crear habitación:** arrastrar → `canCreateRoom` (mínimo 2×2, sin solapes, sin celdas bloqueadas, fondos) → previsualización verde o roja → Confirmar → `createRoom` cobra 10 ✦ por celda → `rebuild()` recalcula celdas y paredes → la vista se reconstruye al detectar el cambio de `house.version`.
2. **Colocar puerta:** cursor → `nearestWall` → `canPlaceOpening` (tiene que haber pared, sin otra abertura, sin objeto delante, sin puerta contigua) → `placeOpening` → `passable()` deja cruzar ese borde.
3. **Comprar mueble:** catálogo → `canPlace` en cada movimiento del cursor → fantasma y puntos de uso → clic → `buy` (valida y cobra) → el objeto guarda `{id, defId, x, z, rot}`.
4. **Ordenar su uso:** clic en el objeto → `interactionsFor` (requisitos, capacidad, ruta) → `order` → `bestSpot` (punto libre más cercano con ruta A*) → reserva → caminar → `arrive` → aplicar efectos por minuto → `finish` libera la reserva y registra el resultado.
5. **Guardar y cargar:** `{version, funds, house.toData(), sim.toData()}` en localStorage o en un JSON exportado. Al cargar, `new House(data)` reconstruye paredes, ocupación y vista solo con esos datos, y `new Simulation` restaura reloj, semilla, acciones, reservas y registro.

## Reglas de construcción

- Un objeto debe estar entero dentro de una sola habitación (si no, «atravesaría una pared»), sin solapar otro objeto de la capa `object` y sin ocupar las celdas de paso de una puerta.
- Necesita al menos un **punto de uso** libre y alcanzable sin cruzar pared. Además, no puede dejar sin acceso a otro objeto.
- Las alfombras (capa `floor`) no bloquean el paso y se pueden superponer con muebles.
- **Dinero:** si no hay fondos, la compra no se hace. Al vender se devuelve el 70 %, o el 100 % si se compró en la misma sesión de construcción (sirve para deshacer). **Eliminar** descarta sin reembolso, con confirmación. Puertas, ventanas y habitaciones devuelven el 70 %.
- Mover conserva el mismo objeto (id y datos). Si se cancela, no se ha cambiado nada.
- Ampliar o achicar es transaccional: si algún objeto quedaría fuera o sin acceso, se revierte con una explicación.

## Reglas de simulación

- **Reloj:** un paso = 1 minuto de juego. Las velocidades son 2, 5 y 12 minutos por segundo real. El tiempo del juego va separado del real, así que pausa, aceleración y paso a paso dan el mismo resultado. La aleatoriedad (paseos) usa una semilla guardada. Está probado que dos ejecuciones iguales coinciden.
- **Necesidades (0–100):** bajan por minuto (Hambre 0,10 · Energía 0,07 · Higiene 0,06 · Diversión 0,09 · Social 0,07), ajustadas por rasgos, y se acotan en cada paso. Por debajo de 8 (crítico), se interrumpe la acción si no ayuda, también si es una orden, y solo si existe en casa algo que lo arregle. Con Energía a 0, el personaje se duerme en el suelo. Con una necesidad bajo 15, el ánimo baja.
- **Acciones:** duración, efectos por minuto, requisitos (p. ej. ver la tele desde el sofá exige una tele en la misma habitación), postura y capacidad. Si una acción deja de ser posible (objeto vendido o movido, ruta bloqueada), se cancela con la razón en el registro.
- **Fórmula de autonomía** (pesos en `CONFIG.autonomy`, editables en ⚙):

  `puntuación = Σ urgencia(n) · min(ganancia_n, 100 − valor_n)/100 · rasgos − 0,01 · pasos`
  `urgencia(n) = (1 − valor/100)² · (×1,5 si está bajo su umbral, ×0,5 si no)`

  El personaje libre evalúa cada 10 minutos. Si la mejor opción no llega a 0,05, queda en estado neutral y a veces pasea. Una vez elegida una acción, no la abandona durante 20 minutos. Después solo cambia por algo que atienda una necesidad bajo su umbral y que puntúe al menos 0,25 más.
- **Órdenes:** tienen prioridad sobre la autonomía y sustituyen la acción actual. Si fallan, explican por qué («En uso por Teo», «No hay ruta (¿falta una puerta?)»).
- **Conversar:** quien inicia camina hasta una celda junto al otro. El otro interrumpe su acción autónoma y espera. Ambos ganan Social, y la relación sube solo al terminar la charla.
- **Ánimo:** se calcula a partir de las necesidades, los sucesos recientes («Recién duchado», «Frustración») y la amistad. No modifica las necesidades.

## Guía visual (v2: lo-fi cálido + interfaz cibercore)

Referencias usadas solo como ambiente: dormitorio de los 2000 con luz de atardecer, CRT, lámpara de lava, torres de CD, guirnaldas y manta con gatos; personajes con ropa urbana texturizada; acabado de consola con píxel grande. No se copia ningún personaje, logotipo ni recurso de esas imágenes.

| | |
|---|---|
| Escena | Madera cálida #9A6234 / #6E4224, crema #F4E6C8, naranja #E0772A, gato #1D1716, rosa chicle en paredes y puertas |
| Luz | Ciclo día/noche ligado al reloj de juego: día cálido, atardecer naranja (sombras largas), noche violeta #1A1230 con una lámpara cálida #FFA860 por habitación y guirnaldas encendidas |
| Post-proceso | Render a 1/2 de resolución (PS1: 1/2,8 · Nítido: 1/1,25), reescalado con píxel nítido, tramado Bayer 4×4, 28 niveles de color, aberración cromática en bordes, líneas de barrido y viñeta. Se apaga en ⚙ → Filtro CRT |
| Personajes | Unos 1,72 m, proporción realista y estilizada. Cara pintada en una textura de 128×64, ropa con texturas de 64 px (vaquero desgastado, cuero, plumífero metálico, camiseta estampada), zapatillas gruesas de suela blanca y cadena cromada |
| Interfaz | Cibercore: fondo #07050F, ventanas tipo sistema operativo antiguo (barra de título degradada, botones _ □ ×), neón cian #5FF6FF, magenta #FF4FA8, ácido #B6FF3D, violeta #9A6BFF, cromo para lo secundario, tipografía monoespaciada y logo cromado con fallo glitch, barras LED segmentadas, líneas de barrido en toda la pantalla |
| iPhone 12 Pro | Diseño vertical de 390×844 con zonas seguras (notch y barra de inicio) y hoja inferior plegable (botón _). Botones de al menos 36–44 px. Gestos: tocar para seleccionar, arrastrar para desplazar, pellizcar para hacer zoom. Al construir, el primer toque previsualiza y el segundo toque (o ✓) confirma; arrastrar con un dedo mueve el fantasma |

**Reemplazar arte:** cada mueble se crea con `CB.Models.furniture(defId)` y mira a +z, centrado en su huella. Para usar modelos reales basta con cambiar esa función por un cargador glTF que devuelva un `THREE.Group` con el mismo tamaño y orientación. Los datos y las reglas no cambian. Lo mismo vale para `CB.Models.character(look)`, que tiene que conservar `legL/legR/armL/armR/head/body`, o adaptar `animateChar`.

## Qué es simulación y qué falta

**Simulado en este prototipo:** la realidad aumentada (los controles de ⚙ solo mueven, giran y escalan el hogar como lo haría un ancla, sin cámara ni detección de superficies); el exterior no se puede recorrer; los personajes atraviesan a los demás y no evitan choques; no hay comida ni objetos de inventario que se gasten; el día y la noche no cambian la luz.

**Pendiente para el juego real:** AR de verdad (WebXR o ARKit/ARCore con detección de planos y aviso de pérdida de seguimiento), necesidad de Vejiga, pisos y escaleras, paredes y aberturas en diagonal, deshacer y rehacer en construcción, objetos de pared (cuadros), evitar choques entre personajes, más interacciones sociales con resultados negativos, animaciones esqueléticas, sonido y modelos o arte definitivos. Tampoco se ha probado el rendimiento en móviles reales.

## v3: estilo clásico, bucle de juego móvil y modo AR

**Estilo por defecto: Clásico.** Imagen limpia a la resolución de la pantalla, luz diurna brillante, sombras suaves y personajes más redondeados. Las opciones Retro y PS1 de ⚙ recuperan el píxel grande y el filtro CRT. No se usan modelos, texturas ni interfaz de ningún juego existente.

**Progreso** (`js/progress.js`, datos en `data.js`: `LEVELS`, `EVENTS`, `QUESTS`, `REL_TIERS`):
- Las acciones dan experiencia (XP). El nivel del hogar desbloquea muebles (campo `level` del catálogo); los bloqueados se ven con 🔒.
- **Eventos cronometrados:** Turno freelance (escritorio CRT), Sesión de DJ (equipo de música, nivel 3) y Reto de cocina (cocina). Durante el evento tocas acciones que gastan Energía y suman puntos. Con 100 puntos se gana la recompensa completa; si se acaba el tiempo, se cobra el 30 % proporcional. El café y el agua recuperan energía, pero tienen un tiempo de espera.
- **Misiones:** hay 3 activas a la vez (botón 📜) y se completan con sucesos estructurados de la simulación y de la construcción.
- **Cola de órdenes:** hasta 3 por personaje. **Amistad:** Conocidos → Amigos → Buenos amigos → Mejores amigos.
- Pruebas: `node tests/progress.test.js` (8) y `node tests/logic.test.js` (17).

**Modo AR** (`js/ar.js`, botón AR). Se elige automáticamente según el dispositivo:
1. **WebXR con detección de superficies:** anillo guía, toque para colocar, la casa se juega en AR, aviso si se pierde el seguimiento. Android/Chrome y navegadores compatibles; **Safari en iPhone no lo ofrece**.
2. **iPhone (Safari): AR Quick Look.** Exporta la casa actual a USDZ; ARKit detecta la mesa o el suelo y permite mover, girar y escalar. Es una instantánea: no se juega dentro.
3. **AR de cámara:** el juego en vivo sobre la cámara trasera, con orientación por giroscopio y botón «Fijar aquí». No detecta superficies.

El enlace de claude.ai corre dentro de un marco que bloquea cámara, sensores y Quick Look. Para AR en el iPhone hay que abrir el juego desde su propia dirección HTTPS (por ejemplo GitHub Pages o Netlify, subiendo esta carpeta tal cual).

**Modelos GLB opcionales:** ver `assets/models/README.txt`. Los muebles se escalan solos a su huella. Kenney y Quaternius bloquean la descarga automática, así que sus ZIP hay que bajarlos a mano.

## Modelos de Kenney (CC0)

`assets/models/` incluye 12 muebles del **Furniture Kit de Kenney** (kenney.nl, licencia CC0; ver `LICENSE-kenney.txt`): cama, sofá, silla, mesa, cocina, nevera, lavabo, ducha, tele CRT vintage, radio, librero y planta. `manifest.json` los asigna al catálogo con `"unit": 2`: los modelos de Kenney miden 1 unidad = 2 m, así que se cargan a escala real y solo se reducen si no caben en su huella. El escritorio CRT, la lámpara de lava, el maletín, la consola y la alfombra de estrellas siguen siendo modelos propios. Si borras `manifest.json`, el juego vuelve a usar los modelos procedurales.

## Desarrollo: correr, construir y desplegar

- **Correr en local:** `node serve.js` y abrir http://localhost:8123. No hay paso de compilación: son scripts clásicos más Three.js r147 en `vendor/`.
- **Pruebas:** `node tests/logic.test.js` y `node tests/progress.test.js`.
- **Modelos:** después de cambiar `assets/models/`, ejecuta `node tools/embed-models.js`, que regenera `pack.js`.
- **Desplegar:** `git push` a `main`. GitHub Pages publica en https://igna265.github.io/casa-burbuja/ en ~1 minuto.

## Rehacer el modo Construir — Etapa 1: escena 3D, terreno grande y cámara orbital

- **Cámara** (`js/camera.js`): perspectiva con órbita libre de 360°, inclinación, zoom suave hacia el cursor, desplazamiento y amortiguación independiente de los fps. Atajos **ISO** (I) y **planta** (O).
  - Ratón: arrastrar = desplazar; botón derecho o central = rotar e inclinar; rueda = zoom.
  - Táctil: un dedo = desplazar; pellizco = zoom; girar dos dedos = rotar; dos dedos arriba/abajo = inclinar.
  - Teclado: Q/E rotar 45°, WASD/flechas desplazar, Z/X inclinar, +/− zoom.
- **Entorno** (`js/environment.js`):
  - Cielo con degradado que sigue la hora.
  - Terreno de 220 m: llano alrededor del lote y colinas suaves a lo lejos. El césped tiene variación de color de baja frecuencia para que no se note la repetición.
  - Lote con césped segado, bordillo y mojones.
  - Calle con líneas, acera y farolas que se encienden de noche.
  - Unos 140 árboles 3D (pinos y frondosos) con `InstancedMesh`: 7 llamadas de dibujo en total.
- **Lote por datos y ampliable** (`house.data.lot`, 32×26 m por defecto, máximo 48×40). Herramienta **📐 Lote** en Construir: amplía hacia el este y el sur sin mover lo construido.
- **Guardado versionado:** v2 con `CB.migrateSave`; las partidas v1 se migran solas.
- **Rendimiento** (1280×800, navegador de pruebas): 22,3 → 18,9 ms por fotograma; 1983 → 1787 llamadas de dibujo.
