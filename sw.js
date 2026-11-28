/* Service worker da versão site (feito por scripts/monta_web.py): abre o app sem internet e entrega os áudios guardados.
   Páginas e listas: primeiro a internet (para receber as atualizações), com a cópia guardada como reserva.
   Áudios, ícones e o resto: primeiro o que está guardado no aparelho; com "Range", para o player poder pular. */
const VERSAO = '20261128-63962e4b';
const APP = 'estudo-app-' + VERSAO, MIDIA = 'estudo-midia-1';  /* MIDIA: o mesmo nome do pwa.js; troque o número se refizer os MP3 */

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(APP).then(c => c.addAll(['index.html', 'manifest.webmanifest', 'icones/icone-192.png', 'icones/icone-512.png']))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('estudo-app-') && k !== APP).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function chave(req) {  /* o mesmo arquivo com ou sem ?…/#…; a raiz é o index.html */
  const u = new URL(req.url);
  u.search = ''; u.hash = '';
  if (u.pathname.endsWith('/')) u.pathname += 'index.html';
  return u.href;
}
const pagina = req => req.mode === 'navigate' || /(\.html?|\/|\.json|\.webmanifest)$/.test(new URL(req.url).pathname);

self.addEventListener('fetch', ev => {
  const req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;  /* IA e YouTube: direto pela internet */
  ev.respondWith(pagina(req) ? redePrimeiro(req) : guardadoPrimeiro(req));
});

async function redePrimeiro(req) {
  const c = await caches.open(APP), k = chave(req);
  const guardado = await c.match(k);
  const rede = fetch(req).then(r => { if (r.ok) c.put(k, r.clone()); return r; });
  if (!guardado) return rede;
  const espera = new Promise(ok => setTimeout(() => ok(guardado), 4000));  /* internet lenta: abre a cópia guardada */
  return Promise.race([rede.catch(() => guardado), espera]);
}

async function guardadoPrimeiro(req) {
  const r = await caches.match(chave(req));
  if (!r) return fetch(req);  /* não guardado: vem da internet (o botão "Guardar tudo" é quem guarda) */
  return req.headers.has('range') ? pedaco(req, r) : r;
}

async function pedaco(req, r) {  /* responde só o trecho pedido (206), como um servidor faria */
  const buf = await r.arrayBuffer(), total = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  let ini = 0, fim = total - 1;
  if (m && m[1] !== '') { ini = +m[1]; if (m[2] !== '') fim = Math.min(+m[2], total - 1); }
  else if (m && m[2] !== '') ini = Math.max(0, total - +m[2]);
  if (ini >= total) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } });
  return new Response(buf.slice(ini, fim + 1), {
    status: 206, statusText: 'Partial Content',
    headers: { 'Content-Type': r.headers.get('Content-Type') || 'audio/mpeg', 'Content-Range': `bytes ${ini}-${fim}/${total}`,
      'Content-Length': String(fim - ini + 1), 'Accept-Ranges': 'bytes' }
  });
}
