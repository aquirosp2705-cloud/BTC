# Estudio BTC

App web para estudiar la historia del precio de bitcoin desde el 17 de julio de 2010 (cuando abrió Mt. Gox) hasta hoy, y para analizar **inversionistas que entraron en las fechas que tú eliges**.

Dirección (una vez publicada): https://aquirosp2705-cloud.github.io/BTC/estudio-btc/

Es una app aparte: no depende de Control Cripto ni la modifica.

## Qué hace

- **Periodo:** eliges desde y hasta, o usas un atajo (todo, entre halvings, último año, 6/3/1 meses, desde el máximo histórico, un año).
- **Velas:** gráfico de velas de 1 hora, 4 horas, día, semana o mes, con volumen y con la presión compradora (compras agresivas frente a ventas agresivas). Marca los tramos de subida y caída más grandes, las velas extremas, los halvings, la media de 200 semanas y los hechos históricos. Al tocar una vela se ve su detalle y se puede agregar un inversionista que entró ese día o estudiar desde o hasta ahí.
- **Inversionistas (hasta 5):** para cada uno, fecha de entrada, monto en dólares y, si quieres, una fecha de revisión (vacía = hoy). Muestra cuánto BTC compró, su mejor y peor momento, los días en pérdida, el **resultado** (lo que vale a la fecha de revisión, o hoy, menos lo que puso: en dólares y en %, y debajo cuánto tiene en dólares a esa fecha) y su estado (siempre en ganancia, se recuperó, devolvió la ganancia, en pérdida, nunca estuvo en ganancia). Un gráfico compara cómo se movió la inversión de cada uno.
- **El analista:** escribe un informe por reglas, a partir de los datos (no usa inteligencia artificial ni inventa causas). Cuenta la historia de cada inversionista, qué habría pasado si vendía por miedo al perder 30% o si vendía al duplicar, los compara entre sí y con los que les vendieron. Además: subidas y caídas más fuertes, compradores agrupados por semana, mes, trimestre o año, días de pánico y de euforia, probabilidad histórica de ganar según el tiempo que se mantiene, caídas de más de 50% y ciclos de halving.
- **Tablas:** cada gráfico tiene su tabla equivalente.
- **Pestaña «Rentabilidad anual»** (dirección con `#rentabilidad`): toma los mismos inversionistas de la primera pestaña y, para cada uno, reparte su ganancia entre el tiempo que la mantuvo y la compara con haber tenido ese dinero **en el banco al 4% anual con interés compuesto mensual** (la tasa se puede cambiar y se recuerda):
  - el banco suma al saldo la tasa ÷ 12 (0.333% al 4%) cada mes, el mismo día del mes en que entró el dinero (31 ene → 28 feb → 31 mar); en el mes en curso, los días que van ganan su parte proporcional. 4% mensual equivale a 4.07% efectivo al año;
  - tiempo mantenido, ganancia total, **por año simple** (total ÷ años) y por mes, **anual compuesta** (TCAC o CAGR = (vale ÷ puso)^(1 ÷ años) − 1, comparada con la tasa efectiva del banco) y **mensual compuesta** (lo mismo con meses, comparada con el 0.333% del banco);
  - lo que tendría en el banco (puso × (1 + tasa ÷ 12)^meses), los intereses, la diferencia en dólares y en puntos por año, y el **precio de empate** (precio de compra × lo mismo que crece el dinero en el banco);
  - con menos de un mes no se anualiza; con menos de un año la tasa anual lleva * porque es una proyección (como piden las normas GIPS) y no se restan puntos por año;
  - un cuadro comparativo (conceptos en filas, inversionistas en columnas), barras de la anual compuesta frente a la línea del banco, un gráfico día a día por inversionista (BTC frente al banco) y el texto del analista, que se puede copiar.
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
| `css/estudio.css` | Colores y diseño (los colores de sube/baja e inversionistas están validados para daltonismo) |
| `js/formato.js` | Formato de números, fechas y montos |
| `js/eventos.js` | Halvings y hechos históricos |
| `js/analisis.js` | Cálculos: velas, tramos, inversionistas, compradores, probabilidades, historia |
| `js/analista.js` | El texto del analista |
| `js/rentabilidad.js` | Pestaña «Rentabilidad anual»: ganancia por año simple y compuesta, el banco con interés compuesto mensual, precio de empate y su texto |
| `js/grafico.js` | Los gráficos (dibujados a mano, sin librerías) |
| `js/app.js` | Une todo: pestañas, controles, datos en vivo, tablas |
| `sw.js`, `manifest.webmanifest`, íconos | Instalación como app y uso sin conexión |
| `tools/datos.py` | Arma `data/btc-diario.json` |
| `tests/` | Pruebas de los cálculos |

## Pruebas

Abrir `tests/correr.html` en el navegador (con un servidor local, por ejemplo `python -m http.server` desde la carpeta `BTC`, y entrar a `/estudio-btc/tests/correr.html`). Si hay Node: `node tests/pruebas.js`.

## Al cambiar archivos

Los archivos se cargan con `?v=5`. Si se cambia alguno, subir el número en `index.html` y en `sw.js` (y el nombre del caché `eb-app-v5`), para que los navegadores tomen la versión nueva.

## Ver los cambios publicados

- La app pide la página (el HTML) siempre preguntándole a GitHub si cambió (`sw.js`), porque GitHub deja que el navegador la guarde 10 minutos.
- Al abrirla, al volver a la ventana y cada 10 minutos, compara el `?v=` de `app.js` de la página abierta con el de la publicada; si son distintos, muestra el aviso «Hay una versión nueva del Estudio BTC» con el botón «Actualizar ahora».
- El botón **«Actualizar»** de la cabecera trae siempre la última versión publicada: primero baja la página nueva (si no hay conexión avisa y no toca nada), luego le pide al modo sin conexión que se ponga al día (`update()`: si `sw.js` cambió, el nuevo se instala con copias recién traídas) y recarga. Al volver dice «Listo: estás viendo la última versión publicada.».
- No quita el modo sin conexión ni borra su copia: Chrome lo reactiva al volver a registrarlo, pero sin la copia, y la app no abriría sin internet hasta la siguiente vez (se vio en la versión 4).
- Sin internet, el modo sin conexión responde con la copia guardada; por eso `sw.js` marca esas respuestas con la cabecera `x-estudio-copia: 1`, y el botón (y la revisión de versión) las reconoce: avisa «No pude actualizar: revisa la conexión…» y no recarga.
- Ese código va dentro de `index.html` (no en `app.js`) para que funcione aunque algún archivo de la app esté viejo o falle.
