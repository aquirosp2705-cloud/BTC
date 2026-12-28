# Control Cripto

Control de tus inversiones en criptomonedas con **precios en vivo**, ganancia/pérdida al instante y precios **mínimos y máximos de hoy, 7 días, 30 días y 1 año**.

**Abrir la app:** https://aquirosp2705-cloud.github.io/BTC/control-cripto/

## Qué hace

- **Vista ligera**: al abrir se ven solo el resumen, **Mis posiciones** y **Órdenes de trading**. Lo demás (bajar tu promedio, promedio después del trading, miedo y codicia, mínimos y máximos, movimientos) queda en una línea cada uno y se abre con **Ver**; la app recuerda en cada aparato lo que dejaste abierto (`js/ligera.js`).
- **Carga tus posiciones actuales** de una vez (monedas + USD invertido o precio promedio) y tu disponible USD.
- **Órdenes de trading**: registra compras o ventas a un precio objetivo (límite, stop, toma de ganancia, stop-loss). La app vigila el precio, también lo que pasó mientras estuvo cerrada, te avisa cuando llega y con **Confirmar** se suman o restan las monedas. Las órdenes de compra se pagan con tu disponible y lo dejan reservado (en cada orden puedes desmarcarlo si la vas a pagar con dinero nuevo).
- **Tu promedio después del trading**: bloque pequeño, justo debajo de las órdenes, que muestra cómo iría quedando tu **precio promedio** si se ejecutan tus compras pendientes, una tras otra (primero la más cercana al precio actual), y el promedio final con tus monedas y lo invertido. Las ventas no cambian el promedio. Es solo un cálculo: tus datos cambian cuando confirmas cada orden.
- **Registra tus compras** en BTC, ETH, SOL, XRP… (52 monedas listas, cualquier par USDT de Binance y miles más vía CoinGecko).
- Escribe los **dólares invertidos** y la app **calcula cuántas monedas** tienes con el precio actual (o el que pagaste, o el precio de esa fecha).
- **Corrige** tus monedas o el monto invertido directamente en la tabla (toca el número con el lápiz) si tu exchange te dio otra cantidad por comisiones.
- **Disponible USD**: tu efectivo para comprar. Las compras pueden descontarse de él y las ventas sumarse. Debajo dice cuánto queda **libre** y cuánto tienes **en órdenes de compra** (la suma de todas; si alguna no usa tu disponible, lo indica aparte).
- **Ganancia / pérdida** por moneda y total, en USD y %, actualizada en vivo con el tipo de cambio (WebSocket de Binance), más la variación de **hoy**.
- **Mínimos y máximos** de Hoy, 7 días, 30 días y 1 año, con % de variación, cuánto está sobre el mínimo y bajo el máximo.
- **Detalle por moneda**: gráfico de precio con tu precio promedio, punto de equilibrio y escenarios (si vuelve al máximo / cae al mínimo).
- **Velas japonesas y estudio sencillo**: toca el gráfico de precio (o *Ver velas y estudio*) y eliges cuánto dura cada vela (**15 min, 1 h, 4 h, 1 día o 1 semana**) y, aparte, el **periodo a estudiar** (de 6 horas a 5 años, o *desde una fecha* que eliges en el calendario; se ofrecen los periodos que dan entre 12 y 800 velas). El gráfico muestra volumen, medias móviles de 20 y 50 velas, el **soporte y la resistencia con su nombre y precio** (también en dos recuadros justo debajo del gráfico, con la distancia al precio), tu precio promedio y los patrones de velas marcados (▲ alcista, ▼ bajista). Debajo, un estudio en lenguaje simple del periodo: tendencia (con sus señales), fuerza del movimiento (RSI), soportes y resistencias, volatilidad, medias móviles y patrones recientes. Se actualiza cada minuto y la vela en curso se mueve con el precio en vivo. Es una lectura automática y educativa, no asesoría financiera.
- **Velas** (pestaña aparte, arriba): gráfico de velas de 15 min, 1 h, 4 h, 1 día o 1 semana de tus monedas, con tres herramientas para trading: **Soporte** (el piso), **Resistencia** (el techo) y **Regla** (la de los traders: recuadro sombreado con flechas que mide el cambio en dólares y %, cuántas velas, cuánto tiempo y el volumen; azul si subió, rojo si bajó). Las marcas se pegan a la punta de las velas, se arrastran, se borran con «Deshacer» y se guardan por moneda en ese aparato. La app también sugiere el soporte y la resistencia más cercanos. El dibujo (`js/velas-grafico.js`) y las medidas (`js/marcas.js`) vienen de los de Estudio BTC (allá la regla es una línea): si se corrige uno, revisar el otro.
- **Mapa de liquidaciones de BTC** (pestaña aparte, arriba): mapa de calor de dónde se liquidarían a la fuerza las posiciones apalancadas, **naranja arriba = shorts** y **azul abajo = longs**, para 1 día, 3 días, 1 semana o 2 semanas. Muestra cuánto hay hasta ±5 %, las zonas fuertes más cercanas con su monto y una explicación sencilla. Es una **estimación propia** con datos públicos de futuros (los mapas reales, como el de Coinglass, son de pago); se actualiza sola cada 5 minutos.
- **Volver siempre a la vista**: el detalle de cada moneda y las velas tienen arriba el botón **‹ Portafolio** y abajo una barra fija que no se va al bajar (**‹ Mi posición** y **‹ Portafolio** en las velas). En el mapa de liquidaciones hay un botón fijo **‹ Mi portafolio**. También funcionan el gesto de volver del iPhone (deslizar desde el borde izquierdo), el botón atrás de Android o del navegador y la tecla Esc.
- **Eventos del mercado** (debajo del mapa): decisión de tasas de la Fed, inflación (IPC, IPP, PCE), empleo (NFP), vacantes (JOLTS), PIB, actas de la Fed y vencimientos de opciones de BTC, con **fecha y hora de Ecuador**, cuánto falta y por qué importa.
  - **Ya salieron**: los de las últimas semanas, con **qué salió** (por ejemplo, si la Fed subió o bajó la tasa, cuánta inflación o cuántos empleos hubo, comparado con lo esperado o con el dato anterior), **qué suele significar para BTC** y **cómo reaccionó BTC** de verdad a los 15 min, 1 h y 24 h (en vivo mientras no pasa un día).
- Ventas con **costo promedio** y ganancia realizada, historial de movimientos, **Deshacer**.
- Exporta a **Excel (CSV)** y respaldo **JSON** (importar/exportar), modo oscuro, ocultar montos (tecla **P**), nueva compra (**N**), nueva orden (**O**), actualizar (**R**).
- **US$ en Inversión** al lado del valor total: todo el dinero que has puesto (lo invertido en cripto + tu disponible) = valor de hoy + la pérdida.
- En los campos de dólares puedes **hacer operaciones**: `300+200`, `1500/3`, `1000-10%`, `2.5x400` (en el celular aparece una barra con + − × ÷ % =).
- **Guarda en GitHub** para ver lo mismo en iPhone, iPad y computador (ver abajo).
- **Se instala como programa** (ícono en el escritorio, la barra de tareas, el Dock o la pantalla de inicio) y se abre en su propia ventana; funciona en el celular.

## Ícono en tu computador (instalar la app)

Abre la app en **Edge** o **Chrome** y pulsa **Instalar app** (arriba a la derecha). Si el navegador todavía no ofrece instalar, el botón muestra los pasos exactos para tu navegador. También: *Ajustes → Ícono en tu escritorio*.

- **Edge (Windows):** menú **…** → **Aplicaciones** → **Instalar este sitio como aplicación**. Al terminar marca *anclar a la barra de tareas*, *anclar a Inicio* y *crear acceso directo en el escritorio*.
- **Chrome:** ícono de instalar en la barra de direcciones, o menú **⋮** → **Transmitir, guardar y compartir** → **Instalar Control Cripto…**.
- **Safari en Mac:** **Archivo** → **Agregar al Dock…**.
- **iPhone / iPad (Safari):** **Compartir** → **Agregar a pantalla de inicio**.

Con clic derecho en el ícono instalado tienes accesos rápidos a **Agregar compra** y **Nueva orden**. Instalada desde Edge o Chrome usa los mismos datos del navegador; en iPhone, iPad y Safari de Mac guarda sus datos aparte (conecta *Guardar en GitHub* dentro de la app del ícono y aparecen). Siempre carga la versión más nueva; sin conexión abre la última que viste.

¿Instalaste en Edge y no quedó el ícono en el escritorio? Escribe `edge://apps` → en Control Cripto **…** → **Crear acceso directo en el escritorio**. En Chrome: `chrome://apps` → clic derecho → **Crear accesos directos…** → Escritorio.

## Guardar en GitHub (iPhone, iPad y computador)

Igual que la app Flujo: tus datos se guardan en tu **repositorio privado** (el mismo de Flujo, `flujo-datos`) en el archivo `cripto/portafolio.json`. Flujo no usa esa carpeta, así que no se mezclan.

1. En el computador donde ya tienes tus datos: *Ajustes* (o el ícono de la nube) → **Guardar en GitHub** → **Usar la conexión de Flujo** o escribe tu **clave única de Flujo** → Conectar. Tus datos se suben.
2. En el iPhone/iPad abre la misma dirección en Safari → ícono de la nube → tu clave única → Conectar. Aparecen tus datos.

Cada cambio se sube solo a los pocos segundos (un commit por cambio: el historial de GitHub es tu copia de seguridad) y los otros dispositivos lo bajan al abrir la app, al volver a ella y cada minuto. Si cambiaste en dos dispositivos a la vez, la app pregunta qué versión conservar. Se niega a guardar en un repositorio público. También puedes conectar con un token *fine-grained* (permiso *Contents: Read and write* solo en tu repositorio privado).

## Privacidad

Sin conectar GitHub, tus datos se guardan **solo en tu navegador** (localStorage). Conectado, se guardan además en tu repositorio privado; la conexión (token) queda solo en cada dispositivo y solo se envía a `api.github.com`. La clave única nunca se guarda. Usa *Ajustes → Exportar respaldo* para tener una copia extra.

## Fuentes de precios

- [Binance](https://www.binance.com) datos públicos de mercado (`data-api.binance.vision`), pares USDT (1 USDT ≈ 1 USD).
- [CoinGecko](https://www.coingecko.com) como respaldo y para monedas que no están en Binance.

Los periodos se calculan desde las 00:00 de tu hora local con velas diarias.

Mapa de liquidaciones y calendario:

- Futuros de BTC de [Binance](https://www.binance.com) (`fapi.binance.com`: velas de 1 hora con compras agresivas e interés abierto) y de [Bybit](https://www.bybit.com) (`api.bybit.com`: interés abierto). Con eso la app estima dónde se abrieron posiciones nuevas, con apalancamientos típicos (5x a 100x), y quita las que ya se liquidaron o se cerraron. Detalle en `js/liq.js`.
- Fechas oficiales de la [Reserva Federal](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm), el [BLS](https://www.bls.gov/schedule/news_release/) y el [BEA](https://www.bea.gov/news/schedule), escritas en `js/events.js` (esas páginas no se pueden leer desde el navegador). Están cargadas hasta diciembre de 2027: hay que agregar 2028 antes; la app avisa 60 días antes de que se acaben.
- Resultados de los eventos que ya salieron: `data/resultados.json` (cifras oficiales de la Reserva Federal, el BLS y el BEA, con lo que esperaba el mercado cuando se sabe). La clave de cada uno es el tipo y la fecha de Nueva York, por ejemplo `cpi:2026-12-10`; el texto en español y la lectura para BTC los arma `js/impact.js`.
- Esos resultados se cargan solos: `tools/resultados.js` corre en GitHub Actions (`.github/workflows/control-cripto-resultados.yml`). Como el horario propio de GitHub se atrasa horas o no corre, una tarea programada de Claude («Control Cripto: lanzar bot de resultados») la lanza de lunes a viernes a las 8:50, 9:50, 10:50, 14:50 y 17:50 de Nueva York; el horario de GitHub (cada 15 minutos los días hábiles) queda de respaldo. Lee las cifras de FRED (que republica tal cual las de BLS y BEA), el comunicado y las actas de la Fed, y lo que esperaba el mercado del calendario público de Forex Factory; prueba la app con el resultado nuevo y lo guarda. Gratis y sin claves. Nunca cambia un resultado escrito a mano. Para verlo o correrlo a mano: pestaña **Actions** del repositorio → «Control Cripto: resultados de eventos» → **Run workflow** (`probar` solo muestra lo que guardaría).
- Reacción de BTC a cada evento: velas de 5 minutos de BTC/USDT de [Binance](https://www.binance.com) (`data-api.binance.vision`). Las de más de un día quedan guardadas en el aparato y no se vuelven a pedir.

## Desarrollo

HTML, CSS y JavaScript sin dependencias ni compilación. Para probar en local:

```bash
python3 -m http.server 8000
```

Pruebas de los cálculos, del estudio de velas, del mapa de liquidaciones, del calendario y de los resultados (una por archivo):

```bash
for f in tests/*.test.js; do node "$f"; done
```

> Herramienta de seguimiento, no es recomendación de inversión.
