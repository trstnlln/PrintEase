const CACHE='printease-3c4cebbac51032d8',ASSETS=["/assets/PDFJS-LICENSE.txt","/assets/app.js","/assets/app.js.LEGAL.txt","/assets/icon-192.png","/assets/icon-512.png","/assets/logo.png","/assets/nano-print-alangilan.jpg","/assets/pdf.mjs","/assets/pdf.worker.mjs","/assets/theme.js","/assets/touch-icon.png","/index.html","/manifest.webmanifest","/styles.css"];
const FILE_SERVICE_ORIGIN="https://printease-campus.consideratefennel8.chatgpt.site",FIREBASE_HOSTING_ORIGINS=["https://printease-ce44e.web.app","https://printease-ce44e.firebaseapp.com"];
// Cache the application shell and versioned public shop photos.
const PHOTO_CACHE = 'printease-shop-photos-v1';
const MAX_PHOTOS = 32;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('printease-') && key !== CACHE && key !== PHOTO_CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

function isShopPhoto(request, url) {
  const publicOrigin = url.origin === self.location.origin ||
    (url.origin === FILE_SERVICE_ORIGIN && FIREBASE_HOSTING_ORIGINS.includes(self.location.origin));
  return publicOrigin && request.destination === 'image' &&
    /^\/api\/shop-media\/(?:nano|[a-f0-9-]{36})$/.test(url.pathname) &&
    /^\?v=[A-Za-z0-9_-]{1,128}$/.test(url.search);
}

async function shopPhoto(request) {
  const cache = await caches.open(PHOTO_CACHE).catch(() => null);
  const saved = await cache?.match(request);
  if (saved) return saved;
  const response = await fetch(request, { credentials: 'omit' });
  if (!response.ok || !['image/png', 'image/jpeg'].includes(response.headers.get('Content-Type'))) return response;
  if (cache) {
    try {
      await cache.put(request, response.clone());
      const entries = await cache.keys();
      await Promise.all(entries.slice(0, Math.max(0, entries.length - MAX_PHOTOS)).map(key => cache.delete(key)));
    } catch {
      // The photo still works online when browser storage is full.
    }
  }
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (isShopPhoto(request, url)) {
    event.respondWith(shopPhoto(request));
    return;
  }
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  if (url.origin !== self.location.origin || !ASSETS.includes(path)) return;
  event.respondWith(fetch(request, { cache: 'no-cache' }).then(response => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(path, copy)));
    }
    return response;
  }).catch(() => caches.match(path)));
});

async function pushOwner(){
 return new Promise(resolve=>{
  const request=indexedDB.open('printease-browser-v1',1);
  request.onupgradeneeded=()=>{for(const name of ['orders','files','settings'])if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name,{keyPath:'id'});};
  request.onerror=()=>resolve(null);
  request.onsuccess=()=>{const database=request.result,transaction=database.transaction('settings','readonly'),read=transaction.objectStore('settings').get('push-owner');read.onsuccess=()=>resolve(read.result?.uid||null);read.onerror=()=>resolve(null);transaction.oncomplete=()=>database.close();};
 });
}
self.addEventListener('push',event=>event.waitUntil((async()=>{
 let message;try{message=event.data.json();}catch{return;}
 const content = {
  ready: ['Your prints are ready', 'Open PrintEase for pickup details.'],
  quote: ['Approve your print quote', 'Open PrintEase to review the shop’s price.'],
  correction: ['The shop requested a correction', 'Open PrintEase to see what needs to change.'],
  'service-quote': ['Review your service quote', 'Open PrintEase to see the price and pickup time.'],
  'service-ready': ['Your service request is ready', 'Open PrintEase for pickup details.'],
  test: ['PrintEase alerts are on', 'You can receive order updates on this device.']
 };
 if(!Object.hasOwn(content,message.type)||typeof message.ownerId!=='string'||await pushOwner()!==message.ownerId)return;
 if(message.type!=='test'&&!/^[A-Za-z0-9_-]{1,128}$/.test(message.orderId||''))return;
 if(message.shopId!==undefined&&(typeof message.shopId!=='string'||!/^(?:nano|[a-f0-9-]{36})$/.test(message.shopId)))return;
 const [title, body] = content[message.type];
 const route=message.type.startsWith('service-')?'service-detail':'detail';
 const requestPath=message.shopId?'/#pickup/'+message.shopId+'/'+route+'/'+message.orderId:'/#'+route+'/'+message.orderId;
 await self.registration.showNotification(title,{
  body,
  icon:'/assets/touch-icon.png',badge:'/assets/touch-icon.png',tag:message.type==='test'?'printease-test':'printease-'+message.type+'-'+(message.shopId?message.shopId+'-':'')+message.orderId,
  data:{path:message.type==='test'?'/#account':requestPath}
 });
})()));
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const path=event.notification.data?.path;
 if(typeof path!=='string'||!/^\/#(?:account|(?:pickup\/(?:nano|[a-f0-9-]{36})\/)?(?:detail|service-detail)\/[A-Za-z0-9_-]{1,128})$/.test(path))return;
 event.waitUntil((async()=>{
  const url=new URL(path,self.location.origin).href;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=windows.find(client=>new URL(client.url).origin===self.location.origin);
  if(existing){await existing.navigate(url);await existing.focus();}else await self.clients.openWindow(url);
 })());
});
