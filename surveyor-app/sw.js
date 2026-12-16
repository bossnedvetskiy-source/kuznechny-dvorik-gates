const CACHE = 'kd-surveyor-v3-v2-sliding-material-reference-20261206-serial-rear-kit-width640-v2-ui-personal-accrual-scope-order-spec-snapshot-accrual-date-post-integrity-art-coating-hardware-sheet-purchase-frame-scope-shared-c10-private-materials-sheathing-service-v4-linked-sheathing-economics-v2-art-reference-demo-v6-filling-scope-order-workflow-economics-projection-sheathing-service-consumption-accepted-norms-design-task-clarity';
const CORE = ['./index.html','./styles.css','./app.js','./v2-home.js','./v2-basket.js','./v2-basket-input.js','./v2-sheet-spec.js','./v2-dimension-units.js','./v2-proposal-preparation.js','./v2-sales-draft.js','./v2-sales-store.js','./v2-sales-ui.js','./v2-order-draft.js','./v2-order-store.js','./v2-order-ui.js','./v2-production-training.js','./v2-production-store.js','./v2-production-sync.js','./v2-local-backup.js','./v2-production-ui.js','./v2-stock-training.js','./v2-stock-store.js','./v2-stock-ui.js','./v2-owner-agenda.js','./v2-owner-agenda-reader.js','./v2-manual-tasks.js','./v2-manual-task-store.js','./v2-assistant-ui.js','./v2-marketing-report.js','./v2-quality-training.js','./v2-quality-store.js','./v2-marketing-ui.js','./v2-business-date.js','./v2-finance-training.js','./v2-finance-store.js','./v2-finance-ui.js','./v2-estimate-quote.js','./v2-economics.js','./v2-material-quantities.js','./v2-owner-economics.js','./v2-scenario-tariffs.js','./v2-tariff-editor.js','./v2-scenario-pricing.js','./v2-product-editor.js','./v2-swing-frame.js','./v2-art-gates.js','./v2-art-dimensions.js','./v2-art-fences.js','./v2-pickets.js','./v2-profile-fence.js','./v2-fence-dimensions.js','./v2-geometry.js','./v2-site-geometry.js','./v2-canopy.js','./v2-canopy-input.js','../naves/geometry.js','../naves/pricing.js','./simple-gate-engine.js','./simple-gate-quote.js','./owner-dashboard.js','./owner-report.js','./owner-sliding.js','./owner-quick.js','../evroshtaketnik/engine.js','./line-builder.js','./calculator-bridge.js','./3d-calculator.js','./3d-compact-editor.js','./3d-product-layout.js','./3d-layout.js','./3d-gate-frame.js','./3d-gate-render.js','./3d-sliding-frame.js','./3d-sliding-render.js','./3d-sliding-installation.js','./3d-sliding-hardware.js','./3d-drawing.js','./3d-calculator.css?v=reference-ux-20261022','./3d-mobile-ui.css?v=quick-offsets-20261019','./3d-compact-editor.css?v=side-editor-20261022','./3d-product.css?v=product-view-20261023','./manifest.webmanifest','./icon.svg','./sliding-gates/index.html','./sliding-gates/pricing.js'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('kd-surveyor-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  // Private HTTP responses must never enter or be replayed from CacheStorage.
  // The account-bound production store is the only permitted offline source.
  const url = new URL(event.request.url);
  if (event.request.headers.has('authorization') || /(?:^|\/)api\/surveyor(?:\/|$)/i.test(url.pathname)) return;
  if (event.request.method !== 'GET') return;
  event.respondWith((async () => {
    // When online always validate styles rather than serving an old CSS from
    // another named cache. Offline still uses the current-version copy.
    const isCss = new URL(event.request.url).pathname.endsWith('.css');
    const cache = await caches.open(CACHE);
    const cached = await cache.match(event.request);
    if (cached && !isCss) return cached;
    try {
      const response = await fetch(event.request);
      if (response.ok && new URL(event.request.url).origin === self.location.origin) {
        cache.put(event.request, response.clone());
      }
      return response;
    } catch {
      if (cached) return cached;
      if (event.request.mode === 'navigate') return cache.match('./index.html');
      throw new Error('offline');
    }
  })());
});
