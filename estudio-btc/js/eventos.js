/* Hitos de la historia de Bitcoin: halvings, crisis, adopción y regulación. Lógica pura, sin dependencias.
   Funciona en el navegador (window.EB.eventos) y en Node (module.exports) para las pruebas.
   Solo hechos con fecha conocida; los precios y las caídas de cada momento los calcula la app con los datos
   (así el texto nunca contradice al gráfico). tipo: halving · origen · crisis · adopcion · regulacion · mercado */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.EB = root.EB || {}).eventos = mod;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* El halving parte a la mitad la cantidad de BTC nuevos que recibe cada bloque minado (oferta nueva). */
  const HALVINGS = [
    { f: '2012-11-28', bloque: 210000, de: 50, a: 25 },
    { f: '2016-07-09', bloque: 420000, de: 25, a: 12.5 },
    { f: '2020-05-11', bloque: 630000, de: 12.5, a: 6.25 },
    { f: '2024-04-20', bloque: 840000, de: 6.25, a: 3.125 },
  ];
  const PROXIMO_HALVING = { f: '2028-04-15', aprox: true, bloque: 1050000, de: 3.125, a: 1.5625 };

  const LISTA = [
    { f: '2009-01-03', tipo: 'origen', t: 'Nace Bitcoin', d: 'Satoshi Nakamoto mina el primer bloque (el «bloque génesis»). Todavía no tiene precio: nadie lo compra ni lo vende.' },
    { f: '2009-01-12', tipo: 'origen', t: 'Primera transacción', d: 'Satoshi envía 10 BTC a Hal Finney, el primer envío entre dos personas.' },
    { f: '2009-10-05', tipo: 'mercado', t: 'Primer precio publicado', d: 'New Liberty Standard publica el primer tipo de cambio: 1 dólar = {1309} BTC (menos de una décima de centavo por BTC).', precio: 0.000764 },
    { f: '2010-05-22', tipo: 'mercado', t: 'Bitcoin Pizza Day', d: 'Laszlo Hanyecz paga {10000} BTC por dos pizzas (unos 41 dólares): la primera compra conocida de algo físico con bitcoin.', precio: 0.0041 },
    { f: '2010-07-17', tipo: 'mercado', t: 'Abre Mt. Gox', d: 'Empieza a operar Mt. Gox, que llegaría a mover la mayor parte del comercio de bitcoin del mundo. Aquí empiezan las velas de este estudio.' },
    { f: '2010-08-15', tipo: 'crisis', t: 'Error de desbordamiento', d: 'Un fallo del programa crea por error 184 mil millones de BTC en un bloque. Se corrige en horas con una nueva versión.' },
    { f: '2011-02-09', tipo: 'mercado', t: 'BTC llega a 1 dólar', d: 'Por primera vez un bitcoin vale lo mismo que un dólar.' },
    { f: '2011-06-08', tipo: 'mercado', t: 'Primera gran burbuja', d: 'Tras semanas de notas de prensa (entre ellas, sobre el mercado ilegal Silk Road), BTC hace su primer gran máximo.' },
    { f: '2011-06-19', tipo: 'crisis', t: 'Hackeo de Mt. Gox', d: 'Roban una cuenta grande de Mt. Gox: el precio se desploma dentro del exchange y el comercio se suspende una semana.' },
    { f: '2012-11-28', tipo: 'halving', t: 'Primer halving', d: 'La recompensa por bloque baja de 50 a 25 BTC: la mitad de monedas nuevas cada día.' },
    { f: '2013-03-16', tipo: 'crisis', t: 'Crisis bancaria de Chipre', d: 'Chipre congela y recorta depósitos bancarios. Crece el interés por bitcoin como dinero fuera de los bancos.' },
    { f: '2013-04-10', tipo: 'crisis', t: 'Desplome en plena euforia', d: 'Mt. Gox se satura por el exceso de operaciones y BTC cae más de la mitad en pocas horas.' },
    { f: '2013-10-02', tipo: 'regulacion', t: 'El FBI cierra Silk Road', d: 'Cierran el mercado ilegal que usaba bitcoin y decomisan sus monedas.' },
    { f: '2013-11-18', tipo: 'regulacion', t: 'Audiencia en el Senado de EE. UU.', d: 'Autoridades de EE. UU. hablan de las monedas virtuales con un tono favorable. BTC pasa los {1000} dólares ese mes.' },
    { f: '2013-12-05', tipo: 'regulacion', t: 'China frena a sus bancos', d: 'El banco central de China prohíbe a los bancos operar con bitcoin.' },
    { f: '2014-02-24', tipo: 'crisis', t: 'Cae Mt. Gox', d: 'Mt. Gox cierra y el 28 de febrero se declara en quiebra: desaparecen unos {850000} BTC de sus clientes. Empieza un largo mercado bajista.' },
    { f: '2015-01-04', tipo: 'crisis', t: 'Hackeo de Bitstamp', d: 'Roban unos {19000} BTC de Bitstamp, uno de los principales exchanges.' },
    { f: '2015-07-30', tipo: 'mercado', t: 'Nace Ethereum', d: 'Se lanza Ethereum, la segunda gran red cripto.' },
    { f: '2016-07-09', tipo: 'halving', t: 'Segundo halving', d: 'La recompensa por bloque baja de 25 a {12.5} BTC.' },
    { f: '2016-08-02', tipo: 'crisis', t: 'Hackeo de Bitfinex', d: 'Roban unos {120000} BTC del exchange Bitfinex.' },
    { f: '2017-03-10', tipo: 'regulacion', t: 'La SEC rechaza el primer ETF', d: 'El regulador de EE. UU. niega el primer fondo cotizado de bitcoin (el de los hermanos Winklevoss).' },
    { f: '2017-08-01', tipo: 'mercado', t: 'Nace Bitcoin Cash', d: 'La red se divide por el debate sobre el tamaño de los bloques: quienes tenían BTC reciben también BCH.' },
    { f: '2017-09-04', tipo: 'regulacion', t: 'China prohíbe las ICO', d: 'China prohíbe las ventas de monedas nuevas (ICO) y días después ordena cerrar sus exchanges.' },
    { f: '2017-12-10', tipo: 'adopcion', t: 'Futuros de bitcoin en Chicago', d: 'Empiezan los futuros de bitcoin en CBOE y, una semana después, en CME: Wall Street ya puede apostar a la baja.' },
    { f: '2018-11-15', tipo: 'crisis', t: 'Guerra de Bitcoin Cash', d: 'Bitcoin Cash se divide en dos y BTC pierde el piso de {6000} dólares que había sostenido todo el año.' },
    { f: '2019-06-18', tipo: 'adopcion', t: 'Facebook anuncia Libra', d: 'Facebook presenta su propia moneda digital; BTC sube con fuerza ese mes.' },
    { f: '2020-03-12', tipo: 'crisis', t: 'Jueves negro (pandemia)', d: 'El miedo por la pandemia hunde todos los mercados a la vez: uno de los peores días de la historia de BTC.' },
    { f: '2020-05-11', tipo: 'halving', t: 'Tercer halving', d: 'La recompensa por bloque baja de {12.5} a {6.25} BTC.' },
    { f: '2020-08-11', tipo: 'adopcion', t: 'Las empresas empiezan a comprar', d: 'MicroStrategy anuncia su primera compra de BTC para su tesorería; otras empresas la siguen.' },
    { f: '2020-10-21', tipo: 'adopcion', t: 'PayPal abre las cripto', d: 'PayPal anuncia la compra y venta de criptomonedas para sus usuarios.' },
    { f: '2021-02-08', tipo: 'adopcion', t: 'Tesla compra BTC', d: 'Tesla anuncia que compró {1500} millones de dólares en bitcoin.' },
    { f: '2021-04-14', tipo: 'adopcion', t: 'Coinbase sale a la bolsa', d: 'El mayor exchange de EE. UU. empieza a cotizar en el Nasdaq.' },
    { f: '2021-05-12', tipo: 'crisis', t: 'Tesla se arrepiente y China aprieta', d: 'Tesla deja de aceptar bitcoin por el consumo de energía y días después China endurece su postura contra la minería.' },
    { f: '2021-06-09', tipo: 'adopcion', t: 'El Salvador adopta bitcoin', d: 'El Salvador aprueba bitcoin como moneda de curso legal (rige desde el 7 de septiembre).' },
    { f: '2021-10-19', tipo: 'adopcion', t: 'Primer ETF de futuros en EE. UU.', d: 'Debuta el primer fondo cotizado de futuros de bitcoin en la bolsa de Nueva York.' },
    { f: '2022-05-09', tipo: 'crisis', t: 'Colapso de Terra (LUNA)', d: 'Se derrumban la moneda estable UST y su red Terra: arrastran a todo el mercado cripto.' },
    { f: '2022-06-13', tipo: 'crisis', t: 'Celsius congela retiros', d: 'Celsius bloquea los retiros de sus clientes; le siguen las quiebras de Three Arrows Capital y Voyager.' },
    { f: '2022-11-08', tipo: 'crisis', t: 'Colapso de FTX', d: 'Se derrumba FTX, uno de los mayores exchanges del mundo (quiebra el 11 de noviembre).' },
    { f: '2023-03-10', tipo: 'crisis', t: 'Quiebra Silicon Valley Bank', d: 'La crisis de los bancos regionales de EE. UU. empuja a muchos hacia BTC.' },
    { f: '2023-06-15', tipo: 'adopcion', t: 'BlackRock pide un ETF', d: 'La mayor gestora de fondos del mundo solicita un ETF de bitcoin al contado.' },
    { f: '2024-01-10', tipo: 'adopcion', t: 'Se aprueban los ETF al contado', d: 'La SEC aprueba los fondos cotizados de bitcoin al contado; empiezan a operar el 11 de enero.' },
    { f: '2024-04-20', tipo: 'halving', t: 'Cuarto halving', d: 'La recompensa por bloque baja de {6.25} a {3.125} BTC.' },
    { f: '2024-11-05', tipo: 'regulacion', t: 'Elecciones en EE. UU.', d: 'Gana Donald Trump, que prometió un gobierno favorable a las cripto.' },
    { f: '2024-12-05', tipo: 'mercado', t: 'BTC pasa los {100000} dólares', d: 'Por primera vez un bitcoin vale más de {100000} dólares.' },
    { f: '2025-01-20', tipo: 'regulacion', t: 'Asume Trump', d: 'Toma de posesión del nuevo gobierno de EE. UU.' },
    { f: '2025-03-06', tipo: 'regulacion', t: 'Reserva Estratégica de Bitcoin', d: 'EE. UU. crea por orden ejecutiva una reserva de bitcoin con monedas que ya tenía decomisadas.' },
    { f: '2025-04-02', tipo: 'crisis', t: 'Aranceles del «Día de la Liberación»', d: 'EE. UU. anuncia aranceles a casi todo el mundo; caen las bolsas y BTC con ellas.' },
    { f: '2025-07-18', tipo: 'regulacion', t: 'Ley GENIUS', d: 'EE. UU. aprueba su primera ley sobre monedas estables (stablecoins).' },
    { f: '2025-10-10', tipo: 'crisis', t: 'La mayor liquidación de la historia', d: 'Tras el anuncio de aranceles del {100%} a China se liquidan a la fuerza unos {19000} millones de dólares en posiciones apalancadas en un solo día.' },
    { f: '2026-12-09', tipo: 'regulacion', t: 'La Fed sube la tasa', d: 'La Reserva Federal sube su tasa {0.25} puntos, a {4.00%}–{4.25%}, y anticipa más subidas en 2027.' },
  ];

  // Los halvings también son eventos de la lista; aquí se agrega el siguiente (estimado)
  const dia = (s) => Date.parse(s + 'T00:00:00Z');
  const TODOS = LISTA.map((e) => Object.assign({ ts: dia(e.f) }, e)).sort((a, b) => a.ts - b.ts);

  /* Eventos entre dos instantes (ms), incluidos. */
  function enRango(a, b) { return TODOS.filter((e) => e.ts >= a && e.ts <= b); }

  /* Eventos a menos de `dias` días de t, el más cercano primero. */
  function cercanos(t, dias) {
    const r = (dias || 7) * 86400000;
    return TODOS.filter((e) => Math.abs(e.ts - t) <= r).sort((a, b) => Math.abs(a.ts - t) - Math.abs(b.ts - t));
  }

  /* Halving anterior y siguiente a un instante. */
  function halvingsDe(t) {
    const hs = HALVINGS.map((h) => Object.assign({ ts: dia(h.f) }, h));
    const prev = hs.filter((h) => h.ts <= t).pop() || null;
    const nextReal = hs.find((h) => h.ts > t);
    const next = nextReal || Object.assign({ ts: dia(PROXIMO_HALVING.f) }, PROXIMO_HALVING);
    return { prev, next };
  }

  /* Eras entre halvings, para los atajos de periodo. */
  function eras(hasta) {
    const out = [];
    const cortes = ['2010-07-17'].concat(HALVINGS.map((h) => h.f));
    const nombres = ['Antes del 1.er halving', 'Entre el 1.er y el 2.º halving', 'Entre el 2.º y el 3.er halving', 'Entre el 3.er y el 4.º halving', 'Desde el 4.º halving'];
    for (let i = 0; i < cortes.length; i++) {
      const a = dia(cortes[i]);
      const b = i + 1 < cortes.length ? dia(cortes[i + 1]) - 86400000 : hasta;
      out.push({ id: 'era' + i, nombre: nombres[i], a, b });
    }
    return out;
  }

  const TIPOS = {
    halving: { nombre: 'Halving', icono: '◆' },
    origen: { nombre: 'Origen', icono: '●' },
    mercado: { nombre: 'Mercado', icono: '●' },
    crisis: { nombre: 'Crisis', icono: '▼' },
    adopcion: { nombre: 'Adopción', icono: '▲' },
    regulacion: { nombre: 'Gobiernos y reguladores', icono: '■' },
  };

  return { HALVINGS, PROXIMO_HALVING, TODOS, TIPOS, enRango, cercanos, halvingsDe, eras };
});
