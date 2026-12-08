/* Sincronización con GitHub: guarda el portafolio en un repositorio PRIVADO (por defecto el de tu app Flujo, flujo-datos)
   en el archivo cripto/portafolio.json, para verlo igual en iPhone, iPad y computador.

   - La conexión (usuario, repositorio, rama, token) vive solo en este dispositivo (localStorage 'cc:gh:v1'); nunca va en
     respaldos, enlaces ni mensajes de error, y solo se envía a api.github.com.
   - Cada cambio se guarda primero aquí y a los pocos segundos se sube (un commit por cambio: el historial de GitHub
     sirve de copia de seguridad). Los cambios de otros dispositivos se bajan al abrir la app, al volver a ella y cada minuto.
   - Si este dispositivo y otro cambiaron a la vez, no se pisa nada: se pregunta qué versión conservar.
   - Se niega a subir datos a un repositorio público. */
(function (CC) {
  'use strict';
  const { store, flujoKey } = CC;
  const CFG_KEY = 'cc:gh:v1';
  const META_KEY = 'cc:sync:v1'; // {sha, rev, pushedRev, kind, last, owner, repo}  (compartido entre pestañas)
  const PATH = 'cripto/portafolio.json';
  const API = 'https://api.github.com';
  const FLUJO_ACCESS = '/flujo-app/acceso.json';
  const PULL_EVERY = 60000;

  const listeners = new Set();
  const status = { state: 'off', msg: '', last: 0, conflict: null };
  let cfg = null;
  let chain = Promise.resolve();
  let pushTimer = 0;
  let applying = false;

  /* ---------- almacenamiento local ---------- */
  function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin espacio */ } }
  function loadCfg() {
    const c = readJSON(CFG_KEY);
    cfg = c && flujoKey.validCfg(c.owner, c.repo, c.branch, c.token) ? c : null;
    return cfg;
  }
  function meta() {
    const m = readJSON(META_KEY) || {};
    return { sha: m.sha || null, rev: m.rev || 0, pushedRev: m.pushedRev || 0, kind: m.kind || 0, last: m.last || 0, owner: m.owner, repo: m.repo };
  }
  function setMeta(p) { writeJSON(META_KEY, Object.assign(meta(), p)); }
  const dirty = (m) => m.rev !== m.pushedRev;

  function emit() { for (const fn of listeners) { try { fn(status); } catch (e) { console.error(e); } } }
  function setStatus(state, msg) {
    status.state = state;
    status.msg = msg || '';
    if (state === 'ok') status.last = Date.now();
    emit();
  }

  /* ---------- GitHub ---------- */
  function friendly(st, body) {
    if (st === 401) return 'GitHub ya no acepta la conexión (el token venció o se borró). Vuelve a conectar.';
    if (st === 403) return (body && /rate limit/i.test(body.message || '')) ? 'GitHub pidió esperar un momento (límite de consultas).' : 'El token no tiene permiso para escribir en ese repositorio.';
    if (st === 404) return 'No se encontró el repositorio (o el token no tiene acceso a él).';
    if (st === 0) return 'Sin conexión con GitHub.';
    return 'GitHub respondió con un error (' + st + ').';
  }
  async function gh(path, opt) {
    const o = opt || {};
    const c = o.cfg || cfg;
    let r;
    try {
      r = await fetch(API + path, {
        method: o.method || 'GET',
        headers: Object.assign({
          Authorization: 'Bearer ' + c.token,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        }, o.body ? { 'Content-Type': 'application/json' } : {}),
        body: o.body ? JSON.stringify(o.body) : undefined,
        cache: 'no-store',
      });
    } catch (e) {
      const err = new Error(friendly(0));
      err.status = 0;
      throw err;
    }
    let body = null;
    try { body = await r.json(); } catch (e) { /* sin cuerpo */ }
    if (!r.ok) {
      const err = new Error(friendly(r.status, body));
      err.status = r.status;
      throw err;
    }
    return body;
  }
  const enc = (s) => s.split('/').map(encodeURIComponent).join('/');
  const filePath = (c) => '/repos/' + enc(c.owner) + '/' + enc(c.repo) + '/contents/' + PATH;

  function b64encode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64decode(b64) {
    const bin = atob(String(b64).replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(out);
  }

  async function getRemote() {
    try {
      const j = await gh(filePath(cfg) + '?ref=' + encodeURIComponent(cfg.branch));
      if (!j || j.type !== 'file') return null;
      let text;
      if (typeof j.content === 'string' && j.content) text = b64decode(j.content);
      else {
        const blob = await gh('/repos/' + enc(cfg.owner) + '/' + enc(cfg.repo) + '/git/blobs/' + j.sha);
        text = b64decode(blob.content);
      }
      const payload = JSON.parse(text);
      if (!payload || typeof payload !== 'object' || !payload.data || typeof payload.data !== 'object') throw new Error('El archivo de GitHub no es un portafolio válido.');
      return { sha: j.sha, payload };
    } catch (e) {
      if (e.status === 404) {
        // ¿No existe el archivo o no hay acceso al repositorio? Distinguirlo para no subir a ciegas.
        await gh('/repos/' + enc(cfg.owner) + '/' + enc(cfg.repo));
        return null;
      }
      throw e;
    }
  }

  function device() {
    const u = navigator.userAgent || '';
    if (/iPad|Macintosh.*Mobile/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'iPad';
    if (/iPhone/.test(u)) return 'iPhone';
    if (/Android/.test(u)) return 'Android';
    if (/Windows/.test(u)) return 'Windows';
    if (/Macintosh/.test(u)) return 'Mac';
    if (/Linux|CrOS/.test(u)) return 'computador';
    return 'Navegador';
  }

  async function putRemote(sha) {
    const payload = { app: 'control-cripto', version: 1, updated: new Date().toISOString(), device: device(), data: store.state };
    const body = {
      message: 'Control Cripto: portafolio actualizado desde ' + device(),
      content: b64encode(JSON.stringify(payload, null, 1) + '\n'),
      branch: cfg.branch,
    };
    if (sha) body.sha = sha;
    const j = await gh(filePath(cfg), { method: 'PUT', body });
    return j && j.content ? j.content.sha : null;
  }

  /* ---------- comparación ---------- */
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  const pick = (s) => ({ cash: s.cash, realized: s.realized, positions: s.positions, watch: s.watch, coins: s.coins, history: s.history, orders: s.orders, demo: s.demo });
  const sameData = (raw) => canon(pick(store.normalize(raw))) === canon(pick(store.normalize(JSON.parse(JSON.stringify(store.state)))));
  function isEmptyLocal() {
    const s = store.state;
    return s.demo || (!Object.keys(s.positions).length && !s.history.length && !(s.orders || []).length && !(s.cash > 0));
  }
  function summary(s) {
    const n = Object.keys(s.positions || {}).length;
    return n + (n === 1 ? ' moneda' : ' monedas') + ', ' + (s.history || []).length + ' movimientos, ' + (s.orders || []).length + ' órdenes';
  }

  /* ---------- sincronización ---------- */
  function run(fn) {
    chain = chain.then(fn).catch((e) => {
      console.warn('Sincronización:', e && e.message);
      setStatus('error', e && e.message ? e.message : 'No se pudo sincronizar.');
    });
    return chain;
  }

  function applyRemote(r, quiet) {
    applying = true;
    try {
      const had = !isEmptyLocal();
      store.replace(r.payload.data, 'Datos de GitHub');
      const m = meta();
      setMeta({ sha: r.sha, pushedRev: m.rev, kind: 0, last: Date.now() });
      if (had && !quiet) status.notice = 'Se cargaron los cambios hechos en ' + (r.payload.device || 'otro dispositivo') + '.';
    } finally {
      applying = false;
    }
  }

  async function pullNow() {
    if (!cfg) return;
    if (status.state === 'conflict') return;
    setStatus('syncing');
    const r = await getRemote();
    const m = meta();
    if (!r) {
      // Todavía no hay archivo en GitHub: sube lo de este dispositivo (si hay algo).
      if (!isEmptyLocal() && !store.state.demo) await pushNow(true);
      else setStatus('ok');
      return;
    }
    if (r.sha === m.sha) {
      if (dirty(m)) await pushNow();
      else setStatus('ok');
      return;
    }
    if (sameData(r.payload.data)) {
      setMeta({ sha: r.sha, pushedRev: m.rev, kind: 0, last: Date.now() });
      setStatus('ok');
      return;
    }
    // GitHub cambió (otro dispositivo)
    const firstTime = !m.sha;
    if ((firstTime && isEmptyLocal()) || (!firstTime && (!dirty(m) || m.kind < 2)) || store.state.demo) {
      applyRemote(r, firstTime);
      setStatus('ok');
      return;
    }
    status.conflict = {
      remote: r,
      remoteInfo: { device: r.payload.device || 'otro dispositivo', updated: r.payload.updated, summary: summary(r.payload.data) },
      localInfo: { device: device(), summary: summary(store.state) },
    };
    setStatus('conflict', 'Hay cambios distintos aquí y en GitHub: elige cuál conservar.');
  }

  async function pushNow(force) {
    if (!cfg) return;
    if (status.state === 'conflict') return;
    if (store.state.demo) { setStatus('ok', 'Datos de ejemplo: no se suben a GitHub.'); return; }
    const m = meta();
    if (!force && !dirty(m) && m.sha) { setStatus('ok'); return; }
    const startRev = m.rev;
    setStatus('syncing');
    try {
      const sha = await putRemote(m.sha);
      const after = meta();
      setMeta({ sha, pushedRev: startRev, kind: after.rev === startRev ? 0 : after.kind, last: Date.now() });
      if (after.rev !== startRev) schedulePush(800);
      setStatus(after.rev !== startRev ? 'pending' : 'ok');
    } catch (e) {
      if (e.status === 409 || e.status === 422) {
        // Otro dispositivo subió algo antes: revisar y decidir sin pisar nada.
        await pullNowAfterReject();
        return;
      }
      throw e;
    }
  }

  async function pullNowAfterReject() {
    const r = await getRemote();
    const m = meta();
    if (!r) { setMeta({ sha: null }); await pushNow(true); return; }
    if (sameData(r.payload.data)) { setMeta({ sha: r.sha, pushedRev: m.rev, kind: 0, last: Date.now() }); setStatus('ok'); return; }
    if (m.kind < 2) { applyRemote(r); setStatus('ok'); return; }
    status.conflict = {
      remote: r,
      remoteInfo: { device: r.payload.device || 'otro dispositivo', updated: r.payload.updated, summary: summary(r.payload.data) },
      localInfo: { device: device(), summary: summary(store.state) },
    };
    setStatus('conflict', 'Hay cambios distintos aquí y en GitHub: elige cuál conservar.');
  }

  function schedulePush(ms) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => run(() => pushNow()), ms == null ? 2500 : ms);
  }

  function onLocalChange(kind) {
    if (!cfg || applying) return;
    const m = meta();
    setMeta({ rev: m.rev + 1, kind: Math.max(m.kind, kind) });
    if (status.state !== 'conflict') { setStatus('pending'); schedulePush(); }
  }

  /* Resolver un conflicto: 'remote' = quedarse con GitHub; 'local' = subir lo de este dispositivo. */
  function resolve(which) {
    const c = status.conflict;
    if (!c) return Promise.resolve();
    status.conflict = null;
    setStatus('syncing');
    if (which === 'remote') {
      applyRemote(c.remote, true);
      setStatus('ok');
      return Promise.resolve();
    }
    setMeta({ sha: c.remote.sha, kind: 2 });
    return run(() => pushNow(true));
  }

  /* ---------- conectar ---------- */
  async function connect(c) {
    if (!c || !flujoKey.validCfg(c.owner, c.repo, c.branch || 'main', c.token)) throw new Error('Revisa el usuario, el repositorio y el token.');
    const cand = { owner: c.owner.trim(), repo: c.repo.trim(), branch: (c.branch || '').trim() || 'main', token: c.token.trim() };
    const repo = await gh('/repos/' + enc(cand.owner) + '/' + enc(cand.repo), { cfg: cand });
    if (!repo || repo.private !== true) throw new Error('Ese repositorio es público: tus datos quedarían a la vista de todos. Usa un repositorio privado.');
    if (!c.branch && repo.default_branch) cand.branch = repo.default_branch;
    const prev = meta();
    cfg = cand;
    writeJSON(CFG_KEY, cfg);
    // Conexión nueva (o a otro repositorio): no hay versión de GitHub conocida todavía.
    if (prev.owner !== cfg.owner || prev.repo !== cfg.repo || !prev.sha) {
      setMeta({ sha: null, rev: 1, pushedRev: isEmptyLocal() ? 1 : 0, kind: isEmptyLocal() ? 0 : 2, owner: cfg.owner, repo: cfg.repo });
    }
    status.conflict = null;
    await run(() => pullNow());
    return cfg;
  }

  async function accessCode() {
    try {
      const r = await fetch(FLUJO_ACCESS, { cache: 'no-store' });
      if (!r.ok) return null;
      return flujoKey.parseAccessFile(await r.text());
    } catch (e) { return null; }
  }

  async function connectWithKey(password) {
    const code = await accessCode();
    if (!code) throw new Error('No encontré el acceso de Flujo (flujo-app/acceso.json). Crea la clave única en Flujo o conecta con un token.');
    const c = await flujoKey.openAccessCode(code, password);
    return connect(c);
  }

  /* Conexión que ya tiene tu app Flujo en ESTE dispositivo (mismo sitio aquirosp2705-cloud.github.io).
     Solo se lee si existe; nunca se crea ni se modifica la base de datos de Flujo. */
  async function flujoConfig() {
    if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return null;
    try {
      const dbs = await indexedDB.databases();
      if (!dbs.some((d) => d && d.name === 'flujoweb')) return null;
    } catch (e) { return null; }
    return new Promise((res) => {
      let req;
      try { req = indexedDB.open('flujoweb'); } catch (e) { res(null); return; }
      req.onupgradeneeded = (e) => { try { e.target.transaction.abort(); } catch (x) { /* nada */ } res(null); };
      req.onerror = () => res(null);
      req.onblocked = () => res(null);
      req.onsuccess = () => {
        const db = req.result;
        try {
          if (!db.objectStoreNames.contains('kv')) { db.close(); res(null); return; }
          const g = db.transaction('kv', 'readonly').objectStore('kv').get('github');
          g.onsuccess = () => {
            db.close();
            const v = g.result;
            res(v && flujoKey.validCfg(v.owner, v.repo, v.branch || 'main', v.token) ? { owner: v.owner, repo: v.repo, branch: v.branch || 'main', token: v.token } : null);
          };
          g.onerror = () => { db.close(); res(null); };
        } catch (e) { try { db.close(); } catch (x) { /* nada */ } res(null); }
      };
    });
  }

  function disconnect() {
    clearTimeout(pushTimer);
    try { localStorage.removeItem(CFG_KEY); localStorage.removeItem(META_KEY); } catch (e) { /* nada */ }
    cfg = null;
    status.conflict = null;
    setStatus('off');
  }

  /* ---------- inicio ---------- */
  function start() {
    loadCfg();
    store.on((kind) => {
      if (kind === 'state') onLocalChange(2);
      else if (kind === 'patch') onLocalChange(1);
    });
    window.addEventListener('storage', (e) => {
      if (e.key === CFG_KEY) { loadCfg(); if (!cfg) setStatus('off'); else run(() => pullNow()); }
    });
    setInterval(() => { if (cfg && !document.hidden && status.state !== 'conflict') run(() => pullNow()); }, PULL_EVERY);
    document.addEventListener('visibilitychange', () => {
      if (!cfg) return;
      if (document.hidden) { if (dirty(meta())) run(() => pushNow()); return; }
      run(() => pullNow());
    });
    window.addEventListener('online', () => { if (cfg) run(() => pullNow()); });
    if (!cfg) { setStatus('off'); return; }
    setStatus(dirty(meta()) ? 'pending' : 'ok');
    run(() => pullNow());
  }

  /* Vuelve a tus datos de GitHub (p. ej. al salir de los datos de ejemplo). */
  function reloadFromGitHub() {
    return run(async () => {
      setStatus('syncing');
      status.conflict = null;
      const r = await getRemote();
      if (r) applyRemote(r, true);
      setStatus('ok');
      return !!r;
    });
  }

  CC.sync = {
    start, connect, connectWithKey, reloadFromGitHub, accessCode, flujoConfig, disconnect, resolve,
    syncNow: () => run(() => pullNow()),
    on: (fn) => listeners.add(fn),
    get status() { return status; },
    get connected() { return !!cfg; },
    get where() { return cfg ? { owner: cfg.owner, repo: cfg.repo, branch: cfg.branch, path: PATH } : null; },
    _meta: meta,
  };
})(window.CC = window.CC || {});
