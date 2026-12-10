"""Arma data/btc-diario.json: una vela diaria de BTC en dólares (hora UTC) por cada día desde el 17-jul-2010.

Fuentes (gratuitas, sin claves):
  1. Mt. Gox (17-jul-2010 al 30-abr-2013), exportado por bitcoinity.org: precio promedio, máximo, mínimo y volumen
     de cada día. No trae apertura ni cierre: el cierre es el precio promedio del día y la apertura, el de la víspera
     (los máximos y mínimos sí son reales). Mt. Gox era el mercado principal de esos años.
  2. Bitstamp (1-may-2013 al 16-ago-2017): velas diarias oficiales de su API.
  3. Binance BTC/USDT (desde el 17-ago-2017): velas diarias oficiales, con el volumen de compras agresivas
     (quién «empujó» el precio: compradores o vendedores).

Uso (Python 3.9 o más nuevo, sin paquetes extra):
    python tools/datos.py            -> descarga todo y escribe data/btc-diario.json
La app completa sola, en vivo, los días posteriores al archivo con Binance; este programa solo hace falta para
renovar el archivo de vez en cuando (que la app cargue rápido).
"""
import datetime as dt
import json
import os
import sys
import time
import urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = os.path.join(AQUI, "..", "data", "btc-diario.json")
UA = {"User-Agent": "Mozilla/5.0 (estudio-btc; datos historicos)"}
INICIO = dt.date(2010, 7, 17)
FIN_GOX = dt.date(2013, 4, 30)  # desde el día siguiente, Bitstamp
INICIO_BINANCE = dt.date(2017, 8, 17)  # primer día de BTC/USDT en Binance
DIA = dt.timedelta(days=1)


def bajar(url, intentos=4):
    ultimo = None
    for i in range(intentos):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read().decode("utf-8")
        except Exception as e:  # noqa: BLE001 - se reintenta cualquier fallo de red
            ultimo = e
            time.sleep(2 + 3 * i)
    raise RuntimeError(f"No se pudo descargar {url}: {ultimo}")


def fecha_utc(ts):
    return dt.datetime.fromtimestamp(ts, dt.timezone.utc).date()


# ---------- 1. Mt. Gox (bitcoinity) ----------
def mtgox():
    base = "https://data.bitcoinity.org/export_data.csv?currency=USD&exchange=mtgox&r=day&timespan=all"
    precio = bajar(base + "&data_type=price&t=l").splitlines()  # Time,avg,max,min
    pv = bajar(base + "&data_type=price_volume&t=l").splitlines()  # Time,price,volume (volumen en USD)
    vol = {}
    for linea in pv[1:]:
        c = linea.split(",")
        if len(c) >= 3 and c[2]:
            vol[c[0][:10]] = float(c[2])
    dias = {}
    for linea in precio[1:]:
        c = linea.split(",")
        if len(c) < 4 or not c[1] or float(c[1]) <= 0:  # 0 = bitcoinity no tiene datos ese día
            continue
        d = dt.date.fromisoformat(c[0][:10])
        if INICIO <= d <= FIN_GOX:
            dias[d] = {"avg": float(c[1]), "max": float(c[2] or c[1]), "min": float(c[3] or c[1]), "v": vol.get(c[0][:10], 0.0)}
    return dias


# ---------- 1b. Blockchain.com: precio promedio diario de los principales exchanges (relleno de Mt. Gox) ----------
def blockchain_com():
    def serie(nombre):
        j = json.loads(bajar(f"https://api.blockchain.info/charts/{nombre}?timespan=all&format=json&sampled=false"))
        return {fecha_utc(int(x["x"])): float(x["y"]) for x in j["values"] if x["y"] > 0}
    precio = serie("market-price")
    vol = serie("trade-volume")  # en USD
    return {d: {"avg": p, "max": p, "min": p, "v": vol.get(d, 0.0), "relleno": True} for d, p in precio.items()}


def velas_gox(gox, bc):
    """Velas del tramo de Mt. Gox: el cierre es el precio promedio del día y la apertura, el de la víspera.
    Los días sin datos de Mt. Gox se completan con blockchain.com. Las mechas sueltas absurdas (una operación a $0,01
    entre precios de $0,06) se recortan a un 60 % por encima o por debajo de los precios de los días vecinos."""
    dias = {}
    rellenos = []
    d = INICIO
    while d <= FIN_GOX:
        if d in gox:
            dias[d] = gox[d]
        elif d in bc:
            dias[d] = bc[d]
            rellenos.append(d.isoformat())
        d += DIA
    fechas = sorted(dias)
    recortes = []
    velas = {}
    prev = None
    for i, d in enumerate(fechas):
        x = dias[d]
        c = x["avg"]
        o = prev if prev is not None else c
        vecinos = [dias[f]["avg"] for f in fechas[max(0, i - 2): i + 3]]
        techo = 1.6 * max(vecinos + [o])
        piso = 0.6 * min(vecinos + [o])
        h = min(x["max"], techo)
        l_ = max(x["min"], piso)
        if h < x["max"] or l_ > x["min"]:
            recortes.append(d.isoformat())
        velas[d] = [o, max(h, o, c), min(l_, o, c), c, x["v"]]
        prev = c
    return velas, rellenos, recortes


# ---------- 2. Bitstamp ----------
def bitstamp(desde, hasta):
    velas = {}
    t = int(dt.datetime(desde.year, desde.month, desde.day, tzinfo=dt.timezone.utc).timestamp())
    fin = int(dt.datetime(hasta.year, hasta.month, hasta.day, tzinfo=dt.timezone.utc).timestamp())
    while t <= fin:
        j = json.loads(bajar(f"https://www.bitstamp.net/api/v2/ohlc/btcusd/?step=86400&limit=1000&start={t}"))
        filas = j["data"]["ohlc"]
        if not filas:
            break
        for f in filas:
            d = fecha_utc(int(f["timestamp"]))
            if desde <= d <= hasta:
                o, h, l, c = (float(f[k]) for k in ("open", "high", "low", "close"))
                velas[d] = [o, h, l, c, float(f["volume"]) * (h + l + c) / 3]  # volumen en BTC -> USD (precio típico)
        ultimo = int(filas[-1]["timestamp"])
        if ultimo < t:
            break
        t = ultimo + 86400
        time.sleep(0.3)
    return velas


# ---------- 3. Binance ----------
def binance(desde):
    velas = {}
    ahora_ms = int(time.time() * 1000)
    t = int(dt.datetime(desde.year, desde.month, desde.day, tzinfo=dt.timezone.utc).timestamp() * 1000)
    while True:
        filas = json.loads(bajar(f"https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&startTime={t}&limit=1000"))
        if not filas:
            break
        for k in filas:
            if k[6] >= ahora_ms:  # la vela de hoy todavía no cerró: la completa la app en vivo
                continue
            d = fecha_utc(k[0] // 1000)
            velas[d] = [float(k[1]), float(k[2]), float(k[3]), float(k[4]), float(k[7]), float(k[10])]
        if len(filas) < 1000:
            break
        t = filas[-1][0] + 86400000
        time.sleep(0.3)
    return velas


def redondear(x):
    if x >= 100:
        return round(x, 2)
    if x >= 1:
        return round(x, 4)
    return round(x, 6)


def main():
    print("Descargando Mt. Gox (bitcoinity) y blockchain.com...")
    gox, rellenos, recortes = velas_gox(mtgox(), blockchain_com())
    print(f"  {len(gox)} días ({len(rellenos)} completados con blockchain.com; {len(recortes)} mechas recortadas: {recortes})")
    print("Descargando Bitstamp...")
    bst = bitstamp(FIN_GOX + DIA, INICIO_BINANCE - DIA)
    print(f"  {len(bst)} días")
    print("Descargando Binance...")
    bnb = binance(INICIO_BINANCE)
    print(f"  {len(bnb)} días")

    todas = {}
    todas.update(gox)
    todas.update(bst)
    todas.update(bnb)
    ultimo = max(todas)
    filas = []
    huecos = []
    prev = None
    d = INICIO
    while d <= ultimo:
        x = todas.get(d)
        if x is None:
            huecos.append(d.isoformat())
            c = prev[3]
            x = [c, c, c, c, 0.0]  # día sin datos: vela plana con el cierre anterior
        fila = [redondear(x[0]), redondear(x[1]), redondear(x[2]), redondear(x[3]), int(round(x[4]))]
        if len(x) > 5:
            fila.append(int(round(x[5])))
        filas.append(fila)
        prev = x
        d += DIA

    # Empalmes entre fuentes (para revisar que no haya saltos)
    for a in (FIN_GOX, INICIO_BINANCE - DIA):
        b = a + DIA
        print(f"  empalme {a} -> {b}: cierre {todas.get(a, [0] * 4)[3]} -> apertura {todas.get(b, [0])[0]}")
    if huecos:
        print(f"  días sin datos (rellenados con el cierre anterior): {len(huecos)}: {huecos[:12]}{' ...' if len(huecos) > 12 else ''}")

    datos = {
        "about": "Velas diarias de BTC en dólares (días en hora UTC), una por día desde «desde». Cada fila: apertura, "
                 "máximo, mínimo, cierre, volumen en USD y, desde el 17-ago-2017 (Binance), el volumen de compras "
                 "agresivas en USD. Lo arma tools/datos.py; la app completa en vivo los días siguientes con Binance.",
        "actualizado": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "desde": INICIO.isoformat(),
        "hasta": ultimo.isoformat(),
        "fuentes": [
            {"desde": INICIO.isoformat(), "hasta": FIN_GOX.isoformat(), "nombre": "Mt. Gox (vía bitcoinity.org)",
             "url": "https://data.bitcoinity.org/markets/price/all/USD/mtgox",
             "nota": "Máximos, mínimos y volumen reales; apertura y cierre con el precio promedio del día. Los días "
                     "sin datos de Mt. Gox (en «rellenos») llevan el precio promedio de blockchain.com; en «recortes», "
                     "días con una operación suelta a un precio absurdo: la mecha se limitó a ±60 % de los días vecinos."},
            {"desde": (FIN_GOX + DIA).isoformat(), "hasta": (INICIO_BINANCE - DIA).isoformat(), "nombre": "Bitstamp",
             "url": "https://www.bitstamp.net/api/"},
            {"desde": INICIO_BINANCE.isoformat(), "hasta": ultimo.isoformat(), "nombre": "Binance (BTC/USDT)",
             "url": "https://www.binance.com/en/trade/BTC_USDT",
             "nota": "Incluye el volumen de compras agresivas (compradores que pagaron el precio de venta)."},
        ],
        "rellenos": rellenos,
        "recortes": recortes,
        "huecos": huecos,
    }
    os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
    cab = json.dumps(datos, ensure_ascii=False, indent=1)[:-2]  # sin el cierre «\n}»
    cuerpo = ",\n".join(json.dumps(f, separators=(",", ":")) for f in filas)
    with open(SALIDA, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(cab + ',\n "d": [\n' + cuerpo + "\n ]\n}\n")
    print(f"Listo: {len(filas)} días ({INICIO} a {ultimo}) -> {os.path.normpath(SALIDA)} ({os.path.getsize(SALIDA) // 1024} KB)")


if __name__ == "__main__":
    sys.exit(main())
