/* Lista curada de monedas: [símbolo, nombre, id CoinGecko, par Binance (null = no cotiza en Binance spot), logo, alias de búsqueda].
   Verificada contra Binance (estado TRADING) y CoinGecko el 2026-12-08. */
(function (root) {
  'use strict';
  const RAW = [
    ["BTC", "Bitcoin", "bitcoin", "BTCUSDT", "1/small/bitcoin.png", ""],
    ["ETH", "Ethereum", "ethereum", "ETHUSDT", "279/small/ethereum.png", ""],
    ["USDT", "Tether", "tether", null, "325/small/Tether.png", "usd dolar"],
    ["BNB", "BNB", "binancecoin", "BNBUSDT", "825/small/bnb-icon2_2x.png", "binance"],
    ["XRP", "XRP", "ripple", "XRPUSDT", "44/small/xrp-symbol-white-128.png", "ripple"],
    ["SOL", "Solana", "solana", "SOLUSDT", "4128/small/solana.png", ""],
    ["USDC", "USD Coin", "usd-coin", "USDCUSDT", "6319/small/USDC.png", ""],
    ["TRX", "TRON", "tron", "TRXUSDT", "1094/small/photo_2026-04-13_09-59-16.png", ""],
    ["DOGE", "Dogecoin", "dogecoin", "DOGEUSDT", "5/small/dogecoin.png", ""],
    ["ADA", "Cardano", "cardano", "ADAUSDT", "975/small/cardano.png", ""],
    ["HYPE", "Hyperliquid", "hyperliquid", "HYPEUSDT", "50882/small/hyperliquid.jpg", ""],
    ["LINK", "Chainlink", "chainlink", "LINKUSDT", "877/small/Chainlink_Logo_500.png", ""],
    ["XLM", "Stellar", "stellar", "XLMUSDT", "100/small/fmpFRHHQ_400x400.jpg", ""],
    ["BCH", "Bitcoin Cash", "bitcoin-cash", "BCHUSDT", "780/small/bitcoin-cash-circle.png", ""],
    ["LTC", "Litecoin", "litecoin", "LTCUSDT", "2/small/litecoin.png", ""],
    ["AVAX", "Avalanche", "avalanche-2", "AVAXUSDT", "12559/small/Avalanche_Circle_RedWhite_Trans.png", ""],
    ["SUI", "Sui", "sui", "SUIUSDT", "26375/small/sui-ocean-square.png", ""],
    ["HBAR", "Hedera", "hedera-hashgraph", "HBARUSDT", "3688/small/hbar.png", ""],
    ["SHIB", "Shiba Inu", "shiba-inu", "SHIBUSDT", "11939/small/shiba.png", ""],
    ["GRAM", "Gram (ex Toncoin)", "the-open-network", "GRAMUSDT", "17980/small/Gram_Circular_Badge.png", "ton toncoin"],
    ["DOT", "Polkadot", "polkadot", "DOTUSDT", "12171/small/polkadot.jpg", ""],
    ["UNI", "Uniswap", "uniswap", "UNIUSDT", "12504/small/uniswap-logo.png", ""],
    ["XMR", "Monero", "monero", null, "69/small/monero_logo.png", ""],
    ["TAO", "Bittensor", "bittensor", "TAOUSDT", "28452/small/ARUsPeNQ_400x400.jpeg", ""],
    ["PEPE", "Pepe", "pepe", "PEPEUSDT", "29850/small/pepe-token.jpeg", ""],
    ["AAVE", "Aave", "aave", "AAVEUSDT", "12645/small/aave-token-round.png", ""],
    ["NEAR", "NEAR Protocol", "near", "NEARUSDT", "10365/small/near.jpg", ""],
    ["ENA", "Ethena", "ethena", "ENAUSDT", "36530/small/ethena.png", ""],
    ["ONDO", "Ondo", "ondo-finance", "ONDOUSDT", "26580/small/ONDO.png", ""],
    ["ICP", "Internet Computer", "internet-computer", "ICPUSDT", "14495/small/Internet_Computer_logo.png", ""],
    ["ETC", "Ethereum Classic", "ethereum-classic", "ETCUSDT", "453/small/ethereum-classic-logo.png", ""],
    ["KAS", "Kaspa", "kaspa", null, "25751/small/kaspa-icon-exchanges.png", ""],
    ["WLD", "Worldcoin", "worldcoin-wld", "WLDUSDT", "31069/small/worldcoin.jpeg", ""],
    ["ARB", "Arbitrum", "arbitrum", "ARBUSDT", "16547/small/arb.jpg", ""],
    ["POL", "POL (ex MATIC)", "polygon-ecosystem-token", "POLUSDT", "32440/small/pol.png", "matic polygon"],
    ["APT", "Aptos", "aptos", "APTUSDT", "26455/small/Aptos-Network-Profile-Picture_%281%29.png", ""],
    ["ATOM", "Cosmos", "cosmos", "ATOMUSDT", "1481/small/cosmos_hub.png", ""],
    ["RENDER", "Render", "render-token", "RENDERUSDT", "11636/small/rndr.png", "rndr"],
    ["INJ", "Injective", "injective-protocol", "INJUSDT", "12882/small/Other_200x200.png", ""],
    ["FIL", "Filecoin", "filecoin", "FILUSDT", "12817/small/filecoin.png", ""],
    ["JUP", "Jupiter", "jupiter-exchange-solana", "JUPUSDT", "34188/small/jup.png", ""],
    ["OP", "Optimism", "optimism", "OPUSDT", "25244/small/Token.png", ""],
    ["TIA", "Celestia", "celestia", "TIAUSDT", "31967/small/tia.jpg", ""],
    ["SEI", "Sei", "sei-network", "SEIUSDT", "28205/small/SEI_2x.png", ""],
    ["FET", "ASI Alliance (FET)", "fetch-ai", "FETUSDT", "5681/small/ASI.png", "asi fetch"],
    ["BONK", "Bonk", "bonk", "BONKUSDT", "28600/small/bonk.jpg", ""],
    ["WIF", "dogwifhat", "dogwifcoin", "WIFUSDT", "33566/small/dogwifhat.jpg", ""],
    ["TRUMP", "Official Trump", "official-trump", "TRUMPUSDT", "53746/small/trump.png", ""],
    ["S", "Sonic", "sonic-3", "SUSDT", "38108/small/200x200_Sonic_Logo.png", "sonic fantom ftm"],
    ["PAXG", "PAX Gold", "pax-gold", "PAXGUSDT", "9519/small/asset-paxg.png", "oro gold"],
    ["DAI", "Dai", "dai", null, "9956/small/Badge_Dai.png", ""],
    ["FDUSD", "First Digital USD", "first-digital-usd", "FDUSDUSDT", "31079/small/FDUSD_icon_black.png", ""],
  ];
  const IMG_BASE = 'https://coin-images.coingecko.com/coins/images/';
  const STABLE = new Set(['USDT', 'USDC', 'DAI', 'FDUSD']);
  const LIST = RAW.map(([sym, name, cg, pair, img, alias]) => ({
    sym, name, cg, pair, img: img ? IMG_BASE + img : '', alias: alias || '', stable: STABLE.has(sym),
  }));
  const BY_SYM = Object.fromEntries(LIST.map((c) => [c.sym, c]));
  const QUICK = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LINK'];
  (root.CC = root.CC || {}).coins = { LIST, BY_SYM, QUICK, STABLE };
})(typeof self !== 'undefined' ? self : this);
