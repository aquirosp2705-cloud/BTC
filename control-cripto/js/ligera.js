/* Vista ligera: a la vista quedan el resumen, las posiciones y las órdenes; los demás bloques aparecen plegados en una
   línea y se abren con un toque. Recuerda en este aparato cuáles dejaste abiertos. No toca los datos ni los cálculos. */
(function (CC) {
  'use strict';
  const KEY = 'cc:ligera:v1';
  const PLEGABLES = ['sec-avg', 'sec-proj', 'sec-miedo', 'sec-rng', 'sec-hist'];
  let abiertos = [];
  try {
    const g = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (Array.isArray(g)) abiertos = g.filter((id) => PLEGABLES.includes(id));
  } catch (e) { /* sin guardado */ }

  function pintar(sec, btn) {
    const abierto = abiertos.includes(sec.id);
    sec.classList.toggle('plegada', !abierto);
    btn.setAttribute('aria-expanded', String(abierto));
    btn.querySelector('span').textContent = abierto ? 'Ocultar' : 'Ver';
  }

  for (const id of PLEGABLES) {
    const sec = document.getElementById(id);
    const cab = sec && sec.querySelector('.card-h');
    const h2 = cab && cab.querySelector('h2');
    if (!h2) continue;
    if (!cab.querySelector('.grow')) cab.insertAdjacentHTML('beforeend', '<span class="grow"></span>');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn sm pl-btn';
    btn.setAttribute('aria-describedby', h2.id);
    btn.innerHTML = '<span></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    cab.appendChild(btn);
    const cambiar = () => {
      abiertos = abiertos.includes(id) ? abiertos.filter((x) => x !== id) : abiertos.concat(id);
      try { localStorage.setItem(KEY, JSON.stringify(abiertos)); } catch (e) { /* sin espacio */ }
      pintar(sec, btn);
    };
    btn.addEventListener('click', cambiar);
    h2.addEventListener('click', cambiar);
    sec.classList.add('plegable');
    pintar(sec, btn);
  }
  CC.ligera = { PLEGABLES };
})(window.CC = window.CC || {});
