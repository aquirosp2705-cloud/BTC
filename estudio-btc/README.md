# Estudio BTC

App web para estudiar la historia del precio de bitcoin desde el 17 de julio de 2010 (cuando abrió Mt. Gox) hasta hoy, y para marcar en el gráfico **soportes, resistencias y reglas**.

Dirección (una vez publicada): https://aquirosp2705-cloud.github.io/BTC/estudio-btc/

Es una app aparte: no depende de Control Cripto ni la modifica.

## Qué hace

- **Periodo:** eliges desde y hasta, o usas un atajo (todo, entre halvings, último año, 6/3/1 meses, desde el máximo histórico, un año).
- **Velas:** gráfico de velas de 1 hora, 4 horas, día, semana o mes, con volumen y con la presión compradora (compras agresivas frente a ventas agresivas). Marca los tramos de subida y caída más grandes, las velas extremas, los halvings, la media de 200 semanas y los hechos históricos. Al tocar una vela se ve su detalle y se puede poner un soporte en su mínimo, una resistencia en su máximo, o estudiar desde o hasta ahí.
- **Marcar en el gráfico:** tres herramientas; se elige una y se toca el gráfico.
  - **Soporte** (el piso) y **Resistencia** (el techo): una línea horizontal que se pega sola a la punta de la vela más cercana. Debajo del gráfico dice a qué distancia está del precio de hoy, o si el precio ya la rompió.
  - **Regla:** se toca el inicio y el final (o se arrastra) y mide el cambio en %, en dólares y en tiempo.
  - Las marcas se arrastran para ajustarlas, se borran con × (con «Deshacer») y quedan guardadas en ese navegador. Máximo 20.
- **El analista:** escribe un informe por reglas, a partir de los datos (no usa inteligencia artificial ni inventa causas). Explica: subidas y caídas más fuertes, compradores agrupados por semana, mes, trimestre o año, días de pánico y de euforia, probabilidad histórica de ganar según el tiempo que se mantiene, caídas de más de 50% y ciclos de halving.
- **Tablas:** cada gráfico tiene su tabla equivalente.
- Tema claro y oscuro, estilo de números 1,234.56 o 1.234,56, funciona en celular y se puede instalar como app.

Todo es educativo: no es asesoría financiera.

## Datos

- `data/btc-diario.json`: una vela diaria (hora UTC) desde el 17-jul-2010. Fuentes:
  - Mt. Gox (vía bitcoinity.org) hasta el 30-abr-2013. Esos días traen máximo, mínimo y volumen reales, pero la apertura y el cierre son el precio promedio del día (la app lo avisa).
  - Bitstamp del 1-may-2013 al 16-ago-2017.
  - Binance BTC/USDT desde el 17-ago-2017, con el volumen de compras agresivas.
- En vivo: al abrir, la app completa los días que falten con Binance (si falla, con Bitstamp) y actualiza el precio cada 2 minutos. Las velas de 1 y 4 horas se traen de Binance cuando se piden (desde agosto de 2017).
- Los hechos históricos y los halvings están en `js/eventos.js`. Los números dentro de esos textos se escriben entre llaves, por ejemplo `{12.5}` o `{4.25%}`, para que salgan con el estilo de números elegido.

### Renovar el archivo de precios

No es obligatorio (la app completa sola los días nuevos), pero de vez en cuando conviene renovarlo para que cargue más rápido. Desde la carpeta `estudio-btc`:

```
python -I -X utf8 tools\datos.py
```

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | La pantalla |
| `css/estudio.css` | Colores y diseño (los colores de sube/baja están validados para daltonismo) |
| `js/formato.js` | Formato de números, fechas y montos |
| `js/eventos.js` | Halvings y hechos históricos |
| `js/analisis.js` | Cálculos: velas, tramos, compradores, probabilidades, historia |
| `js/analista.js` | El texto del analista |
| `js/lineas.js` | Soportes, resistencias y reglas: medidas y distancia al precio de hoy |
| `js/grafico.js` | Los gráficos (dibujados a mano, sin librerías) |
| `js/app.js` | Une todo: controles, datos en vivo, tablas |
| `sw.js`, `manifest.webmanifest`, íconos | Instalación como app y uso sin conexión |
| `tools/datos.py` | Arma `data/btc-diario.json` |
| `tests/` | Pruebas de los cálculos |

## Pruebas

Abrir `tests/correr.html` en el navegador (con un servidor local, por ejemplo `python -m http.server` desde la carpeta `BTC`, y entrar a `/estudio-btc/tests/correr.html`). Si hay Node: `node tests/pruebas.js`.

## Lo que se quitó

En la versión 7 se quitaron los inversionistas y la pestaña «Rentabilidad anual», porque hacían la app muy compleja. El código completo está en el historial de Git, en el commit «Estudio BTC: máximo del día frente a cierre récord y correcciones menores» (versión 6).

## Al cambiar archivos

Los archivos se cargan con `?v=7`. Si se cambia alguno, subir el número en `index.html` y en `sw.js` (y el nombre del caché `eb-app-v7`), para que los navegadores tomen la versión nueva.

## Ver los cambios publicados

- La app pide la página (el HTML) siempre preguntándole a GitHub si cambió (`sw.js`), porque GitHub deja que el navegador la guarde 10 minutos.
- Al abrirla, al volver a la ventana y cada 10 minutos, compara el `?v=` de `app.js` de la página abierta con el de la publicada; si son distintos, muestra el aviso «Hay una versión nueva del Estudio BTC» con el botón «Actualizar ahora».
- El botón **«Actualizar»** de la cabecera trae siempre la última versión publicada: primero baja la página nueva (si no hay conexión avisa y no toca nada), luego le pide al modo sin conexión que se ponga al día (`update()`: si `sw.js` cambió, el nuevo se instala con copias recién traídas) y recarga. Al volver dice «Listo: estás viendo la última versión publicada.».
- No quita el modo sin conexión ni borra su copia: Chrome lo reactiva al volver a registrarlo, pero sin la copia, y la app no abriría sin internet hasta la siguiente vez (se vio en la versión 4).
- Sin internet, el modo sin conexión responde con la copia guardada; por eso `sw.js` marca esas respuestas con la cabecera `x-estudio-copia: 1`, y el botón (y la revisión de versión) las reconoce: avisa «No pude actualizar: revisa la conexión…» y no recarga.
- Ese código va dentro de `index.html` (no en `app.js`) para que funcione aunque algún archivo de la app esté viejo o falle.
