/* Abre el acceso de «clave única» de tu app Flujo (acceso.json, formato FLUJO2) para usar la misma conexión
   con tu repositorio privado de GitHub. Compatible con pairing.js de Flujo:
     código2   = "FLUJO2." + base64url( iteraciones (4 bytes BE) ‖ sal (16) ‖ iv (12) ‖ cifrado ‖ etiqueta (16) )
     clave AES = PBKDF2-HMAC-SHA256( clave normalizada, sal, iteraciones ) → AES-256-GCM
     AAD       = "flujoweb-clave-unica-v2" ‖ iteraciones (4 bytes)        contenido: {"o","r","b","t","c"}
   La clave nunca se guarda ni se envía a ningún lado; el token resultante solo se usa con api.github.com. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CC = root.CC || {}; root.CC.flujoKey = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PREFIX2 = 'FLUJO2.';
  const AAD2 = new TextEncoder().encode('flujoweb-clave-unica-v2');
  const ITER_MIN = 600000;
  const ITER_MAX = 10000000;
  const SALT = 16;
  const IV = 12;
  const TAG = 16;
  const MAX_INPUT = 2000;
  const ACCESS_FORMAT = 'flujo-acceso-1';

  const RE_OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?$/;
  const RE_REPO = /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;
  const RE_BRANCH = /^(?!-)(?!.*\.\.)(?!.*\/\/)(?!.*\/$)[A-Za-z0-9._/-]{1,200}$/;
  const RE_TOKEN = /^[\x21-\x7E]{4,255}$/;

  const MSG = {
    empty: 'Escribe tu clave única de Flujo.',
    wrong: 'Esa no es tu clave. Revísala (no importan mayúsculas, tildes ni espacios) y vuelve a intentarlo.',
    garbled: 'El acceso publicado de Flujo está dañado. Créalo de nuevo en el dispositivo donde ya usas Flujo.',
    invalid: 'Tu clave abrió el acceso, pero lo que contiene no es válido. Crea la clave única de nuevo en Flujo.',
    unsupported: 'Este navegador no permite abrir la clave única. Usa Safari, Chrome, Edge o Firefox actualizados (con https).',
  };

  class KeyError extends Error {
    constructor(code, message) { super(message); this.name = 'KeyError'; this.code = code; }
  }

  const TYPO = [[/[‘’‚‛′`]/gu, "'"], [/[“”„‟″]/gu, '"'], [/[‐-―−]/gu, '-']];
  function normalizePassword(text) {
    let s = String(text == null ? '' : text).normalize('NFKD').replace(/\p{M}+/gu, '');
    for (const [rx, to] of TYPO) s = s.replace(rx, to);
    s = s.toLowerCase();
    return s.replace(/[\s\p{Cf}]+/gu, '');
  }
  function normalizePasswordV22(text) {
    let s = String(text == null ? '' : text).normalize('NFKD').replace(/\p{M}+/gu, '');
    s = s.toLowerCase();
    return s.replace(/[\s­​-‍⁠﻿]+/gu, '');
  }

  function toBase64url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromBase64url(text) {
    if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) return null;
    let bin;
    try { bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)); } catch (e) { return null; }
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const concat = (...parts) => {
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  };

  function webcrypto() {
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (!c || !c.subtle || typeof c.getRandomValues !== 'function') throw new KeyError('UNSUPPORTED', MSG.unsupported);
    return c;
  }

  function isAccessCode(text) { return typeof text === 'string' && text.startsWith(PREFIX2); }

  /* acceso.json → código, o null si no es un acceso válido. Nunca lanza. */
  function parseAccessFile(input) {
    try {
      const o = typeof input === 'string' ? JSON.parse(input) : input;
      if (!o || typeof o !== 'object' || o.formato !== ACCESS_FORMAT) return null;
      const code = typeof o.codigo === 'string' ? o.codigo.trim() : '';
      if (!isAccessCode(code) || code.length > MAX_INPUT || !/^FLUJO2\.[A-Za-z0-9_-]+$/.test(code)) return null;
      return code;
    } catch (e) { return null; }
  }

  function validCfg(o, r, b, t) {
    return typeof o === 'string' && RE_OWNER.test(o) && typeof r === 'string' && RE_REPO.test(r) &&
      typeof b === 'string' && RE_BRANCH.test(b) && typeof t === 'string' && RE_TOKEN.test(t);
  }

  /* Abre «FLUJO2.…» con la clave única → {owner, repo, branch, token}. Lanza KeyError (sin secretos en el mensaje). */
  async function openAccessCode(code, password) {
    let c;
    try { c = webcrypto(); } catch (e) { throw new KeyError('UNSUPPORTED', MSG.unsupported); }
    const text = typeof code === 'string' ? code.trim() : '';
    if (!isAccessCode(text) || text.length > MAX_INPUT) throw new KeyError('FORMAT', MSG.garbled);
    const body = text.slice(PREFIX2.length);
    const bytes = fromBase64url(body);
    if (!bytes || bytes.length < 4 + SALT + IV + TAG + 1 || toBase64url(bytes) !== body) throw new KeyError('FORMAT', MSG.garbled);
    const it = ((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3];
    if (!(it >= ITER_MIN && it <= ITER_MAX)) throw new KeyError('FORMAT', MSG.garbled);
    const pw = normalizePassword(password);
    if (!pw) throw new KeyError('KEY', MSG.empty);
    const head = bytes.slice(0, 4);
    const salt = bytes.slice(4, 4 + SALT);
    const iv = bytes.slice(4 + SALT, 4 + SALT + IV);
    const sealed = bytes.slice(4 + SALT + IV);
    const tryKey = async (k) => {
      try {
        const material = await c.subtle.importKey('raw', new TextEncoder().encode(k), 'PBKDF2', false, ['deriveKey']);
        const aes = await c.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: it }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
        return new Uint8Array(await c.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: concat(AAD2, head), tagLength: TAG * 8 }, aes, sealed));
      } catch (e) { return null; }
    };
    let plain = await tryKey(pw);
    const old = normalizePasswordV22(password);
    if (!plain && old && old !== pw) plain = await tryKey(old);
    if (!plain) throw new KeyError('KEY', MSG.wrong);
    let obj;
    try { obj = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain)); } catch (e) { throw new KeyError('INVALID', MSG.invalid); } finally { plain.fill(0); }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new KeyError('INVALID', MSG.invalid);
    const { o, r, b, t } = obj;
    if (!validCfg(o, r, b, t)) throw new KeyError('INVALID', MSG.invalid);
    return { owner: o, repo: r, branch: b, token: t };
  }

  return { openAccessCode, parseAccessFile, normalizePassword, validCfg, KeyError, RE_OWNER, RE_REPO, RE_BRANCH, RE_TOKEN };
});
