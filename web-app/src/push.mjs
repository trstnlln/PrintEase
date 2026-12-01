import * as db from './db.mjs';
import {apiUrl} from './hosting.mjs';
import {abortable} from './abort.mjs';

const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
const keyBytes=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export function pushSupported(){return !!(globalThis.isSecureContext&&globalThis.Notification&&navigator.serviceWorker&&globalThis.PushManager);}
export async function pushRequest(user,path,body,method='POST'){
 if(!user)throw new Error('Sign in to manage pickup alerts.');
 const response=await fetch(apiUrl('/api/push/'+path),{method,headers:{Authorization:'Bearer '+await user.getIdToken(),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',signal:AbortSignal.timeout(20000)});
 const data=await response.json();if(!response.ok)throw new Error(data.error?.message||'Pickup alerts could not update. Try again.');return data;
}
export function shopPushRequest(user, shopId, path) {
 return pushRequest(user, shopId ? 'shops/' + encodeURIComponent(shopId) + '/' + path : path);
}
export function pickupAlertMessage(result) {
 if (result.sent || result.already) {
  if (result.failed || result.expired || result.invalid) return 'Pickup alert accepted for at least one device. Some devices could not be reached.';
  if (result.untracked) return 'Pickup alert accepted. PrintEase could not record the delivery.';
  return result.sent ? 'Pickup alert sent.' : 'The pickup alert was already sent.';
 }
 if (result.failed) return 'The notification service could not send the alert. The customer can still check Orders.';
 if (result.expired || result.invalid) return 'Ask the customer to re-enable pickup alerts in Account. They can still check Orders.';
 return 'The customer has no device with pickup alerts enabled. They can still check Orders.';
}
export async function clearLocalAlerts(){
 await db.remove('settings','push-owner');
 const registration=await navigator.serviceWorker?.getRegistration();
 for(const notification of await registration?.getNotifications?.()||[])notification.close();
}
export async function pushState(uid){
 if(!pushSupported())return {supported:false,enabled:false};
 const registration=await navigator.serviceWorker.getRegistration(),subscription=await registration?.pushManager.getSubscription();
 const owner=await db.get('settings','push-owner');
 return {supported:true,enabled:Notification.permission==='granted'&&!!subscription&&owner?.uid===uid};
}
export async function reconcilePushUser(uid){
 const owner=await db.get('settings','push-owner');
 if(owner&&owner.uid!==uid)await disablePush(null);
 return pushState(uid);
}

async function subscribeDevice(manager,applicationServerKey){
 const options={userVisibleOnly:true,applicationServerKey};
 const existing=await manager.getSubscription();
 if(existing){
  const current=new Uint8Array(existing.options?.applicationServerKey||[]);
  if(!current.length||current.length===applicationServerKey.length&&current.every((value,index)=>value===applicationServerKey[index]))return existing;
  await existing.unsubscribe();
 }
 try{return await manager.subscribe(options);}
 catch(error){if(error?.name!=='AbortError')throw error;}
 // Chrome can temporarily lose the connection to its push service during registration.
 await new Promise(resolve=>setTimeout(resolve,600));
 return await manager.getSubscription() ?? manager.subscribe(options);
}

// Call directly inside a click handler: iPhone requires the permission prompt to start
// during the user gesture, before network or service-worker awaits.
export function enablePush(user){
 if(!pushSupported())return Promise.reject(new Error('On iPhone, add PrintEase to your Home Screen in Safari, then open it there to enable alerts. Use a browser that supports notifications.'));
 if(!user)return Promise.reject(new Error('Sign in before enabling alerts.'));
 if(navigator.onLine===false)return Promise.reject(new Error('Reconnect to the internet, then enable pickup alerts again.'));
 const permission=Notification.requestPermission();
 return (async()=>{
  if(await permission!=='granted')throw new Error('Allow notifications in your browser settings, then try again.');
  let applicationServerKey;
  try{
   const response=await fetch(apiUrl('/api/push/config'),{cache:'no-store',signal:AbortSignal.timeout(15000)});
   const config=await response.json();
   if(response.ok&&config.enabled&&typeof config.publicKey==='string')applicationServerKey=keyBytes(config.publicKey);
  }catch{
   throw new Error('PrintEase could not connect to the alert service. Try again in a moment.');
  }
  if(applicationServerKey?.length!==65||applicationServerKey[0]!==4){
   throw new Error('Background alerts are unavailable right now. Check Orders for updates.');
  }
  let registration;
  try{registration=await abortable(navigator.serviceWorker.ready,AbortSignal.timeout(10000));}
  catch{throw new Error('PrintEase could not finish preparing alerts. Reopen the app, then try again.');}
  let subscription;
  try{subscription=await subscribeDevice(registration.pushManager,applicationServerKey);}
  catch(error){
   if(error?.name==='NotAllowedError')throw new Error('Allow notifications for PrintEase in your browser settings, then try again.');
   throw new Error('Your browser could not register this device for alerts. Check your connection and notification settings, then try again.');
  }
  await pushRequest(user,'subscriptions',subscription.toJSON());
  await db.put('settings',{id:'push-owner',uid:user.uid});
  return {supported:true,enabled:true};
 })();
}
export async function disablePush(user){
 // Remove local ownership before any network request, including offline sign-out.
 await clearLocalAlerts();
 const registration=await navigator.serviceWorker?.getRegistration(),subscription=await registration?.pushManager.getSubscription();
 if(!subscription)return;
 const id=await hash(subscription.endpoint);
 await subscription.unsubscribe();
 try{await pushRequest(user,'subscriptions/'+id,null,'DELETE');}catch{/* No local notifications can display after opt-out. */}
}
