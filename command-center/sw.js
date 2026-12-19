// NEXUS app shell worker. The build copies this file to dist/sw.js and fills in
// the two marked values.
//
// What it does: keeps one complete copy of the app (one build, never a mix) so
// the app opens with no signal, and always asks the network first for the page
// itself so a new version shows up the next time the app is opened.
// What it never touches: the engine, Claude, fonts, or anything outside this
// app's own folder.

const BUILD = "20261219105315-90b4a24"
const FILES = ["apple-touch-icon.png","assets/__vite-browser-external-D4E4102l.js","assets/index-9_HxyodL.css","assets/index-DEfE4N2C.js","assets/node.browser-DIW2tP9o.js","favicon.ico","icon-192.png","icon-512.png","icon-maskable-512.png","index.html","logo.png","manifest.webmanifest"]

const CACHE = 'nexus-shell-' + BUILD
const SCOPE = new URL('./', self.location.href)
const PAGE = new URL('index.html', SCOPE).href
const PAGE_WAIT_MS = 4000

const isHashed = path => path.startsWith('assets/')

async function fill() {
  const got = await Promise.all(FILES.map(async path => {
    const url = new URL(path, SCOPE).href
    // Files with a content hash in their name never change, so the browser's own copy is fine.
    // Everything else is fetched fresh, or an old page could be stored next to new files.
    const res = await fetch(url, { cache: isHashed(path) ? 'default' : 'reload' })
    if (!res.ok) throw new Error('could not fetch ' + path + ' (' + res.status + ')')
    return [url, res]
  }))
  const page = got.find(([url]) => url === PAGE)
  if (!page) throw new Error('index.html is not in the file list')
  // The page must belong to this build. If the host serves another one (a deploy in
  // progress, or a newer build already), give up: nothing is stored, the worker in
  // charge stays in charge, and the build that is really out brings its own worker.
  const html = await page[1].clone().text()
  if (!html.includes('content="' + BUILD + '"')) throw new Error('the host serves another build')
  const cache = await caches.open(CACHE)
  await Promise.all(got.map(([url, res]) => cache.put(url, res)))
}

self.addEventListener('install', event => {
  event.waitUntil(fill().then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('nexus-shell-') && name !== CACHE) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

async function page() {
  const stored = () => caches.match(PAGE, { cacheName: CACHE })
  const timer = new Promise(resolve => setTimeout(resolve, PAGE_WAIT_MS, null))
  const fresh = fetch(PAGE, { cache: 'no-store' }).then(res => (res.ok ? res : null), () => null)
  // Network first. Slow or no network: the stored page, and the stored build with it.
  return (await Promise.race([fresh, timer])) || (await stored()) || (await fresh) || Response.error()
}

async function file(request) {
  return (await caches.match(request, { cacheName: CACHE })) || fetch(request)
}

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return
  const inside = url.pathname.slice(SCOPE.pathname.length)
  if (inside === 'version.json' || inside === 'sw.js') return
  if (request.mode === 'navigate') {
    if (inside === '' || inside === 'index.html') event.respondWith(page())
    return
  }
  event.respondWith(file(request))
})
