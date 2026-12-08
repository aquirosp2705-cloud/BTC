# Control Cripto

Control de tus inversiones en criptomonedas con **precios en vivo**, ganancia/pérdida al instante y precios **mínimos y máximos de hoy, 7 días, 30 días y 1 año**.

**Abrir la app:** https://aquirosp2705-cloud.github.io/BTC/control-cripto/

## Qué hace

- **Carga tus posiciones actuales** de una vez (monedas + USD invertido o precio promedio) y tu disponible USD.
- **Órdenes de trading**: registra compras o ventas a un precio objetivo (límite, stop, toma de ganancia, stop-loss). La app vigila el precio, también lo que pasó mientras estuvo cerrada, te avisa cuando llega y con **Confirmar** se suman o restan las monedas (con opción de usar tu disponible, que queda reservado).
- **Registra tus compras** en BTC, ETH, SOL, XRP… (52 monedas listas, cualquier par USDT de Binance y miles más vía CoinGecko).
- Escribe los **dólares invertidos** y la app **calcula cuántas monedas** tienes con el precio actual (o el que pagaste, o el precio de esa fecha).
- **Corrige** tus monedas o el monto invertido directamente en la tabla (toca el número con el lápiz) si tu exchange te dio otra cantidad por comisiones.
- **Disponible USD**: tu efectivo para comprar. Las compras pueden descontarse de él y las ventas sumarse.
- **Ganancia / pérdida** por moneda y total, en USD y %, actualizada en vivo con el tipo de cambio (WebSocket de Binance), más la variación de **hoy**.
- **Mínimos y máximos** de Hoy, 7 días, 30 días y 1 año, con % de variación, cuánto está sobre el mínimo y bajo el máximo.
- **Detalle por moneda**: gráfico de precio con tu precio promedio, punto de equilibrio y escenarios (si vuelve al máximo / cae al mínimo).
- Ventas con **costo promedio** y ganancia realizada, historial de movimientos, **Deshacer**.
- Exporta a **Excel (CSV)** y respaldo **JSON** (importar/exportar), modo oscuro, ocultar montos (tecla **P**), nueva compra (**N**), nueva orden (**O**), actualizar (**R**).
- Funciona en el celular (se puede instalar como app desde el navegador).

## Privacidad

Tus datos se guardan **solo en tu navegador** (localStorage). No hay servidor ni cuenta. Usa *Ajustes → Exportar respaldo* para no perderlos o pasarlos a otro dispositivo.

## Fuentes de precios

- [Binance](https://www.binance.com) datos públicos de mercado (`data-api.binance.vision`), pares USDT (1 USDT ≈ 1 USD).
- [CoinGecko](https://www.coingecko.com) como respaldo y para monedas que no están en Binance.

Los periodos se calculan desde las 00:00 de tu hora local con velas diarias.

## Desarrollo

HTML, CSS y JavaScript sin dependencias ni compilación. Para probar en local:

```bash
python3 -m http.server 8000
```

Pruebas de los cálculos:

```bash
node --test tests/calc.test.js
```

> Herramienta de seguimiento, no es recomendación de inversión.
