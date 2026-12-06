/* Guarda os arquivos do app no aparelho para ele abrir sem internet.
 * TROCAR a VERSAO sempre que publicar uma mudança. */
const PREFIXO = 'checklist-mapa-';
const VERSAO = PREFIXO + '2026-12-05-10';
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/mapa.css', 'css/relatorio.css', 'icones/icone.svg',
  'js/config.js', 'js/util.js', 'js/db.js', 'js/servidor.js', 'js/dados.js', 'js/sinc.js', 'js/acesso.js', 'js/fotos.js', 'js/nota.js', 'js/plano.js', 'js/planotelas.js', 'js/app.js', 'js/telas.js', 'js/avaliacao.js', 'js/pdf.js', 'js/descritivo.js', 'js/paginas.js', 'js/relatorio.js', 'js/assinaturas.js', 'js/planilha.js', 'js/ajuda.js', 'js/iniciar.js',
  'dados/checklist.json', 'dados/regras.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO)
    .then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

// Apaga só as cópias antigas DESTE app (nunca as de outro app no mesmo endereço).
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith(PREFIXO) && n !== VERSAO).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(VERSAO).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
