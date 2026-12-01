import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import 'fake-indexeddb/auto';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {mountPreviewPages} from '../src/pdf-preview.mjs';
import * as db from '../src/db.mjs';
import {defaults} from '../src/model.mjs';
import {adminPriorities, inboxView} from '../src/service-desk.mjs';
globalThis.__PE_TEST__=true;
const {PrintEase}=await import('../src/app.mjs');
async function setup(t){const window=new Window({url:'https://test.printease.example/'});for(const name of ['window','document','location','history','localStorage','navigator'])Object.defineProperty(globalThis,name,{configurable:true,value:window[name]});Object.defineProperty(globalThis,'crypto',{configurable:true,value:webcrypto});window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){this.open=false;};document.body.innerHTML='<div id="app"></div><div id="toast"></div><div id="modal-root"></div>';await db.transact(['orders','files','settings'],tx=>{for(const name of ['orders','files','settings'])tx.objectStore(name).clear();});const app=new PrintEase({demo:true});t.after(async()=>{app.close();await window.happyDOM.abort();});await app.start();return app;}
test('a new print request asks for a shop before opening the guarded draft', async t => {
 const app = await setup(t);
 await app.backend.login(false);
 const click = action => app.onClick({target:document.querySelector(`[data-action="${action}"]`),preventDefault(){}});
 await click('new-request');
 assert.equal(app.s.route,'print-shop');
 assert.match(document.querySelector('h1').textContent,/Choose a print shop/);
 assert.equal(document.getElementById('pdf-input'),null);
 await click('request-at-shop');
 assert.equal(app.s.route,'request');
 assert.equal(document.querySelector('[data-action="review"]').disabled,true);
});
test('customers can choose another accepting shop when starting a request from a paused shop',async t=>{
 const app = await setup(t);
 await app.backend.login(false);
 const id = 'bbbbbbbb-0000-4000-a000-bbbbbbbbbbbb';
 const shop = {...app.s.settings,id,name:'Gigaprint Alangilan Batangas',acceptingOrders:true};
 app.s.shopsAvailable = true;
 app.s.settings = {...app.s.settings,acceptingOrders:false};
 app.backend.shops = async()=>[shop,{...shop,id:'archived',name:'Archived shop',archived:true}];
 app.backend.selectShop = async selected=>{
  assert.equal(selected,id);
  Object.assign(app.s,{shopId:id,settings:shop});
 };
 const click = selector=>app.onClick({target:document.querySelector(selector),preventDefault(){}});
 await click('[data-action="new-request"]');
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(document.querySelector('[data-action="request-at-shop"][data-id=""]').disabled,true);
 assert.equal(document.querySelector('[data-action="request-at-shop"][data-id="archived"]'),null);
 await click(`[data-action="request-at-shop"][data-id="${id}"]`);
 assert.equal(app.s.route,'request');
 assert.equal(app.s.shopId,id);
 assert.match(document.querySelector('.page-title').textContent,/Send to Gigaprint Alangilan Batangas/);
});
test('pull to refresh works on signed-in screens and preserves navigation and draft state', async t => {
 const app = await setup(t);
 await app.backend.login(false);
 window.happyDOM.setViewport({width: 360, height: 800});
 const originalDraft = app.s.draft;
 let requests = 0, resolveRefresh;
 app.backend.refresh = () => {
  requests++;
  return new Promise(resolve => { resolveRefresh = resolve; });
 };

 function touch(type, x, y, ended = false) {
  const event = new window.Event(type, {bubbles: true, cancelable: true});
  Object.defineProperty(event, 'touches', {value: ended ? [] : [{identifier: 1, clientX: x, clientY: y}]});
  document.querySelector('.workspace').dispatchEvent(event);
  return event;
 }

 function pull(x = 120, y = 300) {
  touch('touchstart', 120, 200);
  const move = touch('touchmove', x, y);
  touch('touchend', x, y, true);
  return move.defaultPrevented;
 }

 for (const route of ['home', 'orders', 'account', 'request', 'detail', 'history']) {
  app.go(route, route === 'detail' ? app.s.orders[0].id : '');
  const before = requests;
  assert.equal(pull(120, 230), true);
  assert.equal(pull(240, 220), false);
  document.querySelector('.workspace').scrollTop = 80;
  assert.equal(pull(), false);
  assert.equal(requests, before);
  document.querySelector('.workspace').scrollTop = 0;
  assert.equal(pull(), true);
  assert.equal(requests, before + 1);
  assert.match(document.querySelector('.pull-refresh-status').textContent,/Refreshing/);
  assert.equal(pull(), false);
  resolveRefresh();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(app.s.route, route);
  assert.equal(app.s.draft === originalDraft, true);
  assert.equal(document.querySelector('.pull-refresh-status').hidden, true);
 }
});

test('mobile navigation stays on request pages and refreshes preserve the workspace scroll', async t => {
 const app = await setup(t);
 await app.backend.login(false);
 window.happyDOM.setViewport({width:360,height:800});
 const workspace = () => document.querySelector('.workspace');
 const active = () => document.querySelector('.bottom-nav [aria-current="page"]')?.getAttribute('href');
 app.go('request');
 assert.equal(active(),'#orders');
 assert.equal(document.querySelectorAll('.bottom-nav a').length,3);
 workspace().scrollTop = 240;
 app.render();
 assert.equal(workspace().scrollTop,240);
 await app.openOrder(app.s.orders[0].id);
 assert.equal(active(),'#orders');
 assert.equal(workspace().scrollTop,0);
 app.go('account');
 assert.equal(active(),'#account');
});
test('the customer Home puts the print action first and keeps existing drafts reachable',async t=>{
 const app=await setup(t);await app.backend.login(false);
 const firstAction=()=>document.querySelector('.customer-home .hero button');
 assert.equal(firstAction().textContent,'New print request');
 assert.equal(firstAction().dataset.action,'new-request');
 assert.ok(firstAction().classList.contains('lime'));
 const home = document.querySelector('.customer-home');
 const cards = Array.from(home.children);
 assert.ok(cards.indexOf(home.querySelector('.hero')) < cards.indexOf(home.querySelector('.shop-card')));
 assert.ok(cards.indexOf(home.querySelector('.shop-card')) < cards.indexOf(home.querySelector('.queue-status-card')));
 app.s.draft.pdf={name:'Draft.pdf',pages:1,bytes:100};
 app.s.settingsError='Shop details could not sync.';
 app.render();
 assert.equal(firstAction().textContent,'Continue your draft');
 assert.equal(firstAction().dataset.action,'continue-request');
 assert.equal(firstAction().disabled,false);
 assert.equal(document.querySelector('.customer-home .pickup-card [data-action="order"]').textContent,'View request');
});
test('appearance follows the system until toggled and preserves the current screen', async t => {
 const app = await setup(t);
 const script = await readFile(new URL('../dist/assets/theme.js', import.meta.url), 'utf8');
 const meta = document.createElement('meta');
 meta.name = 'theme-color';
 document.head.append(meta);
 const media = new window.EventTarget();
 media.matches = true;
 window.matchMedia = () => media;
 runInNewContext(script, {window, document});
 assert.equal(document.documentElement.dataset.theme, 'dark');
 assert.equal(localStorage.getItem('pe_theme'), null);
 app.go('home');
 const toggle = () => document.querySelector('[data-theme-toggle]');
 assert.equal(toggle().getAttribute('aria-pressed'), 'true');
 const signIn = document.querySelector('[data-action="demo-student"]');
 toggle().click();
 assert.equal(document.documentElement.dataset.theme, 'light');
 assert.equal(meta.content, '#f7f7f5');
 assert.equal(localStorage.getItem('pe_theme'), 'light');
 assert.equal(toggle().getAttribute('aria-pressed'), 'false');
 assert.equal(signIn, document.querySelector('[data-action="demo-student"]'));
 media.dispatchEvent(new window.Event('change'));
 assert.equal(document.documentElement.dataset.theme, 'light');
 await app.backend.login(false);
 assert.ok(document.querySelector('.top-actions [data-theme-toggle]'));
 toggle().click();
 assert.equal(meta.content, '#17181a');
 assert.equal(localStorage.getItem('pe_theme'), 'dark');
 const restored = new Window({url: window.location.href});
 t.after(() => restored.happyDOM.abort());
 restored.localStorage.setItem('pe_theme', localStorage.getItem('pe_theme'));
 restored.matchMedia = () => new restored.EventTarget();
 runInNewContext(script, {window: restored, document: restored.document});
 assert.equal(restored.document.documentElement.dataset.theme, 'dark');
});
test('the student greeting reads a surname-first profile without its separating comma',async t=>{
 const app=await setup(t);await app.backend.login(false);
 app.s.session.name='Villena, Ana Marie';app.render();
 assert.equal(document.querySelector('h1').textContent,'Hello, Ana.');
 app.s.session.name='Ana Villena, Jr.';app.render();
 assert.equal(document.querySelector('h1').textContent,'Hello, Ana.');
});
test('invalid copies disable submission and updates do not replace the focused field',async t=>{const app=await setup(t);await app.backend.login(false);app.s.draft.pdf={name:'Two.pdf',pages:2,bytes:100};app.s.draft.options={...defaults(),pages:2};app.go('request');const input=document.getElementById('copies');input.focus();input.value='0';app.onInput({target:input});assert.equal(document.querySelector('[data-action="review"]').disabled,true);assert.equal(document.getElementById('copies'),input);input.value='2';app.onInput({target:input});assert.equal(document.getElementById('summary-total').textContent,'₱40.00');assert.equal(document.querySelector('[data-action="review"]').disabled,false);});
test('confirmation submits one request and updates the student list',async t=>{const app=await setup(t);await app.backend.login(false);app.s.draft={id:'ui-order',pdf:{name:'Report.pdf',pages:2,bytes:100},file:new Blob(['%PDF-example']),options:{...defaults(),pages:2},rawCopies:'1'};app.go('request');app.review();assert.match(document.getElementById('modal-root').textContent,/₱20\.00/);await app.onClick({target:document.querySelector('[data-action="confirm"]'),preventDefault(){}});assert.equal(app.s.route,'orders');assert.equal(app.s.orders.filter(o=>o.id==='ui-order').length,1);assert.match(document.body.textContent,/Report.pdf/);assert.match(document.body.textContent,/Request ID ui-order/);});
test('admin can reject with a reason and the student sees it',async t=>{const app=await setup(t);await app.backend.login(true);app.go('detail','sample-1043');app.status('Rejected');const reason=document.getElementById('reject-reason');assert.equal(document.querySelector('[data-action="reject-confirm"]').disabled,true);reason.value='Please upload the final PDF.';app.onInput({target:reason});await app.onClick({target:document.querySelector('[data-action="reject-confirm"]'),preventDefault(){}});await app.backend.login(false);app.go('detail','sample-1043');assert.match(document.body.textContent,/Please upload the final PDF/);assert.match(document.body.textContent,/Rejected/);});
test('file and account names cannot inject HTML',async t=>{const app=await setup(t);await app.backend.login(false);app.s.orders[0].fileName='<img id="injected" src=x onerror=bad()>';app.render();assert.equal(document.querySelector('#injected'),null);assert.match(document.body.textContent,/<img id="injected"/);});
test('installation guide provides Android Chrome and iPhone Safari steps',async t=>{
 const app=await setup(t);
 await app.onClick({target:document.querySelector('[data-action="install"]'),preventDefault(){}});
 const dialog=document.getElementById('modal-root');
 assert.match(dialog.textContent,/Android · Chrome/);
 assert.match(dialog.textContent,/Install app/);
 assert.match(dialog.textContent,/iPhone · Safari/);
 assert.match(dialog.textContent,/Add to Home Screen/);
 assert.match(dialog.textContent,/Live orders need an internet connection/);
});

test('only the platform administrator can add shops and customers can choose a shop', async t => {
 const app = await setup(t);
 const rows = [];
 app.backend.shops = async () => [...rows];
 app.backend.createShop = async (id, profile, staffUid) => {
  assert.ok(app.s.session.manageShops);
  assert.equal(staffUid, 'print-staff-uid');
  rows.push({id,...profile});
 };
 await app.backend.login(true);
 app.s.session.manageShops = true;
 app.s.shopsAvailable = true;
 app.s.nanoStaffAvailable = true;
 app.go('home');
 const click = selector => app.onClick({target: document.querySelector(selector),preventDefault(){}});
 assert.equal(document.querySelector('[data-action="open-shops"]').textContent,'Manage printing shops');
 await click('[data-action="open-shops"]');
 await new Promise(resolve=>setTimeout(resolve,0));
 let assignedStaff;
 app.backend.assignShopStaff=async(shopId,uid)=>{assignedStaff=[shopId,uid];};
 await click('[data-action="add-shop-staff"]');
 const assignment=document.getElementById('add-shop-staff-form');
 assignment.elements.namedItem('staffUid').value='nano-staff-uid';
 await app.onSubmit({target:assignment,preventDefault(){}});
 assert.deepEqual(assignedStaff,['','nano-staff-uid']);
 const form = document.getElementById('add-shop-form');
 assert.ok(form);
 for (const [name,value] of Object.entries({name:'Rehearsal Shop',address:'Pickup near campus',pickupHours:'8 AM–5 PM',staffUid:'print-staff-uid'})) {
  const input = form.elements.namedItem(name);
  input.value = value;
  app.onInput({target:input});
 }
 await app.onSubmit({target:form,preventDefault(){}});
 assert.equal(rows.length,1);
 assert.match(document.body.textContent,/Rehearsal Shop/);
 const staffButton=`[data-action="add-shop-staff"][data-id="${rows[0].id}"]`;
 for (const uid of ['first-staff','second-staff']) {
  await click(staffButton);
  const form=document.getElementById('add-shop-staff-form');
  assert.match(form.textContent,/Rehearsal Shop/);
  form.elements.namedItem('staffUid').value=uid;
  await app.onSubmit({target:form,preventDefault(){}});
  assert.deepEqual(assignedStaff,[rows[0].id,uid]);
 }
 await app.backend.login(false);
 app.go('shops');
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(document.getElementById('add-shop-form'),null);
 assert.equal(document.querySelector('[data-action="add-shop-staff"]'),null);
 app.backend.selectShop = async id => { assert.equal(id, rows[0].id); app.s.shopId = id; app.s.settings = rows[0]; };
 await click('[data-action="select-shop"]');
 assert.equal(app.s.route,'home');
 assert.match(document.body.textContent,/Rehearsal Shop/);
 assert.equal(document.querySelector('a[href="#service-new"]'),null);
});

test('customer Home lists shops with photos and Maps links without shop selection controls', async t => {
 const app=await setup(t);
 window.happyDOM.setViewport({width:360,height:800});
 const stylesheet=document.createElement('style');
 stylesheet.textContent=await readFile(new URL('../dist/styles.css',import.meta.url),'utf8');
 document.head.append(stylesheet);
 await app.backend.login(false);
 const id='aaaaaaaa-0000-4000-a000-aaaaaaaaaaaa';
 const mapUrl='https://maps.app.goo.gl/ShopExample';
 app.s.shopsAvailable=true;
 app.backend.shops=async()=>[
  {...app.s.settings,id,name:'Rehearsal Print Shop',serviceCatalog:{scan:25,'school-supplies':0},media:{mapUrl,photoVersion:'test-photo'}},
  {...app.s.settings,id:'archived',name:'Closed Print Shop',archived:true,acceptingOrders:false}
 ];
 app.go('home');
 await new Promise(resolve=>setTimeout(resolve,0));
 const section=()=>document.querySelector('.home-shops');
 assert.match(section().textContent,/Nano Print Alangilan/);
 assert.match(section().textContent,/Rehearsal Print Shop/);
 assert.doesNotMatch(section().textContent,/Closed Print Shop|School supplies|Selected shop|Open shop/);
 assert.equal(section().querySelector('[data-action="select-shop"]'),null);
 assert.match(section().textContent,/Scan · From ₱25\.00/);
 assert.equal(document.querySelectorAll('.customer-home .shop-card').length,2);
 assert.ok(section().querySelector('.shop-logo'));
 assert.equal(section().querySelector('.shop-photo').getAttribute('src'),`/api/shop-media/${id}?v=test-photo`);
 assert.equal(section().querySelector(`a[href="${mapUrl}"]`).textContent,'View location');
 assert.equal(section().querySelectorAll('.shop-details').length,2);
 for (const card of section().querySelectorAll('.shop-card')) {
  assert.ok(card.classList.contains('shop-card--home'));
  const [header, info, actions]=card.children;
  assert.ok(header.matches('.shop-card-header'));
  assert.ok(header.firstElementChild.matches('.shop-symbol'));
  assert.ok(header.lastElementChild.matches('.shop-heading'));
  assert.ok(info.matches('.shop-info') && info.querySelector('.shop-details'));
  assert.ok(actions.matches('.shop-actions') && actions.querySelector('a.button.outline'));
  assert.equal(window.getComputedStyle(card).gridTemplateColumns,'minmax(0, 1fr)');
  assert.match(window.getComputedStyle(header).gridTemplateColumns,/minmax\(0, 1fr\)$/);
 }
});

test('a customer can start a service request from the card of a different shop',async t=>{
 const app=await setup(t);
 await app.backend.login(false);
 const shopId='bbbbbbbb-0000-4000-a000-bbbbbbbbbbbb';
 const shop={...app.s.settings,id:shopId,name:'Gigaprint'};
 Object.assign(app.s,{shopsAvailable:true,scopedServicesAvailable:true,shopId:''});
 app.backend.shops=async()=>[shop];
 app.backend.selectShop=async id=>{
  assert.equal(id,shopId);
  Object.assign(app.s,{shopId,settings:shop});
 };
 app.go('home');
 await new Promise(resolve=>setTimeout(resolve,0));
 const button=document.querySelector(`[data-action="request-shop-service"][data-id="${shopId}"]`);
 assert.equal(button.getAttribute('aria-label'),'Request a service at Gigaprint');
 assert.equal(document.querySelectorAll('.home-shops [data-action="request-shop-service"]').length,2);
 assert.equal(document.querySelector('.service-entry'),null);
 assert.equal(document.querySelector('a[href="#service-new"]'),null);
 await app.onClick({target:button,preventDefault(){}});
 assert.equal(app.s.route,'service-new');
 assert.equal(app.services.shopId,shopId);
 assert.match(document.querySelector('.page-title').textContent,/Gigaprint/);
});

test('PrintEase Admin Home lists every active shop and Shop Staff Home stays in its assigned shop', async t => {
 const app=await setup(t);
 await app.backend.login(true);
 const nano={...app.s.settings,id:'',name:'Nano Print Alangilan'};
 const giga={...nano,id:'aaaaaaaa-0000-4000-a000-aaaaaaaaaaaa',name:'Gigaprint'};
 app.s.shopsAvailable=true;
 app.s.session.manageShops=true;
 app.backend.shops=async()=>[nano,giga,{...giga,id:'closed',name:'Closed Shop',archived:true}];
 app.go('home');
 await new Promise(resolve=>setTimeout(resolve,0));
 const directory=document.querySelector('.home-shops');
 assert.deepEqual([...directory.querySelectorAll('h3')].map(heading=>heading.textContent),['Nano Print Alangilan','Gigaprint']);
 assert.equal(directory.querySelector('[data-action="select-shop"]'),null);
 assert.equal(document.querySelector('[data-action="open-shops"]').textContent,'Manage printing shops');
 app.s.session.manageShops=false;
 app.s.shopId=giga.id;
 app.s.settings=giga;
 app.render();
 assert.equal(document.querySelector('.home-shops'),null);
 assert.equal(document.querySelector('.shop-card h3').textContent,'Gigaprint');
});

test('shop staff can edit their own profile and the platform admin can delete after confirmation',async t=>{
 const app=await setup(t);
 await app.backend.login(true);
 const id='aaaaaaaa-0000-4000-a000-aaaaaaaaaaaa';
 let shop={...app.s.settings,id,name:'Assigned Shop',version:1,serviceCatalog:{scan:25,'school-supplies':0}};
 app.s.shopsAvailable=true;
 app.s.shopId=id;
 app.s.settings=shop;
 app.s.shopArchiveAvailable=true;
 app.backend.shops=async()=>[shop,{...shop,id:'other',name:'Other Shop'}];
 app.backend.editShop=async(shopId,fields,version)=>{
  assert.equal(shopId,id);
  assert.equal(version,1);
  shop={...shop,...fields,version:2};
  app.s.settings=shop;
 };
 app.backend.saveShopMedia=async(shopId,form)=>{
  assert.equal(shopId,id);
  assert.equal(form.get('mapUrl'),'https://maps.app.goo.gl/EditedShop');
  shop={...shop,media:{mapUrl:form.get('mapUrl')}};
 };
 app.go('shops');
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.doesNotMatch(document.body.textContent,/Other Shop/);
 assert.equal(document.querySelector('[data-action="delete-shop"]'),null);
 assert.equal(document.querySelector('#add-shop-form'),null);
 const click=selector=>app.onClick({target:document.querySelector(selector),preventDefault(){}});
 await click('[data-action="edit-shop"]');
 const form=document.getElementById('edit-shop-form');
 assert.match(form.textContent,/Shop services/);
 assert.doesNotMatch(form.textContent,/School supplies/);
 const price = form.querySelector('#edit-catalog-price-scan');
 price.value = '40';
 app.onInput({target:price});
 form.elements.namedItem('name').value='Renamed Shop';
 form.elements.namedItem('mapUrl').value='https://maps.app.goo.gl/EditedShop';
 await app.onSubmit({target:form,preventDefault(){}});
 assert.match(document.body.textContent,/Renamed Shop/);
 assert.equal(shop.serviceCatalog.scan,40);
 app.s.session.manageShops=true;
 let archived=false;
 app.backend.archiveShop=async shopId=>{
  assert.equal(shopId,id);
  archived=true;
  shop={...shop,archived:true,acceptingOrders:false};
  app.s.settings=shop;
 };
 app.render();
 await click(`[data-action="delete-shop"][data-id="${id}"]`);
 assert.equal(archived,false);
 assert.match(document.getElementById('modal-root').textContent,/Existing orders and files stay available/);
 await click('[data-action="confirm"]');
 assert.equal(archived,true);
 assert.match(document.body.textContent,/Past shops/);
});

test('page selection updates the quote without replacing the focused field and rejects invalid ranges',async t=>{
 const app=await setup(t);await app.backend.login(false);app.s.draft.pdf={name:'Ten.pdf',pages:10,bytes:100};app.s.draft.options={...defaults(),pages:10};app.go('request');const input=document.getElementById('page-ranges');input.focus();input.value='1-3, 5';app.onInput({target:input});assert.equal(document.getElementById('summary-total').textContent,'₱40.00');assert.equal(document.getElementById('page-ranges'),input);input.value='11';app.onInput({target:input});assert.equal(document.querySelector('[data-action="review"]').disabled,true);assert.match(document.getElementById('range-help').textContent,/between 1 and 10/);
});
test('admin settings persist, price quotes remain stable, and paused requests cannot submit',async t=>{
 const app=await setup(t);await app.backend.login(true);app.go('settings');for(const [id,value] of [['shop-name','Nearby print shop'],['rate-bw','4']]){const input=document.getElementById(id);input.value=value;app.onInput({target:input});}await app.onSubmit({target:document.getElementById('shop-form'),preventDefault(){}});assert.equal(app.s.settings.rates.bw,4);assert.equal(app.s.route,'account');assert.match(document.body.textContent,/₱4.00/);
 await app.backend.login(false);assert.equal(app.s.orders.find(o=>o.id==='sample-1042').estimatedCost,48);app.s.draft.pdf={name:'Two.pdf',pages:2,bytes:100};app.s.draft.options={...defaults(),pages:2};app.go('request');assert.equal(document.getElementById('summary-total').textContent,'₱20.00');
 await app.backend.login(true);await app.backend.saveSettings({...app.s.settings,acceptingOrders:false});await app.backend.login(false);app.go('request');assert.equal(document.querySelector('[data-action="review"]').disabled,true);assert.match(document.body.textContent,/paused new requests/);
});
test('shop details are escaped and pickup guidance consistently refers to shops near campus',async t=>{
 const app=await setup(t);await app.backend.login(false);
 assert.equal(document.querySelector('.shop-logo img').getAttribute('src'),'/assets/nano-print-alangilan.jpg');
 app.s.settings.name='<img id="shop-xss" src=x>';app.render();
 assert.equal(document.querySelector('.shop-logo'),null);assert.equal(document.getElementById('shop-xss'),null);assert.doesNotMatch(document.body.textContent,/Campus Print Shop|campus print shop/);assert.match(document.body.textContent,/near campus/);
});
async function selectedFile(pages=2){const {samplePDF}=await import('../src/demo.mjs');const file=new Blob([samplePDF(pages)],{type:'application/pdf'});file.name='iPhone.pdf';return file;}
test('returning from the phone file picker preserves the signed-in account and selected PDF',async t=>{
 const app=await setup(t);await app.backend.login(false);app.go('request');const uid=app.s.session.uid;let refreshes=0;
 app.backend.refresh=async()=>{refreshes++;app.s.session=null;app.s.route='home';};
 const pending=app.pick(await selectedFile(2));window.dispatchEvent(new window.Event('focus'));await pending;
 assert.equal(refreshes,0);assert.equal(app.s.session.uid,uid);assert.equal(app.s.route,'request');assert.equal(app.s.draft.pdf.pages,2);assert.equal(app.s.draft.pdf.name,'iPhone.pdf');
 assert.match(document.body.textContent,/File ready to preview/);assert.equal(document.querySelector('[data-action="review"]').disabled,false);
});
test('Safari autofilled credentials are read from the form before it is re-rendered',async t=>{
 const app=await setup(t);app.s.mode='live';app.s.auth.register=true;app.render();let received;
 app.backend.email=async(...args)=>{received=args;};
 document.getElementById('auth-name').value='Safari Student';document.getElementById('auth-email').value='safari@example.com';document.getElementById('auth-password').value='good-password-123';
 await app.onSubmit({target:document.getElementById('auth-form'),preventDefault(){}});
 assert.deepEqual(received,['safari@example.com','good-password-123','Safari Student']);
});
test('startup keeps sign-in hidden until the session check finishes and Google sign-in stays readable', async t => {
 const app = await setup(t);
 const stylesheet = document.createElement('style');
 stylesheet.textContent = await readFile(new URL('../dist/styles.css', import.meta.url), 'utf8');
 document.head.append(stylesheet);
 app.s.mode = 'live';
 for (const theme of ['light', 'dark']) {
  document.documentElement.dataset.theme = theme;
  app.s.ready = false;
  app.render();
  assert.match(document.querySelector('.startup [role="status"]').textContent,/Getting your print desk ready/);
  assert.equal(document.querySelector('#auth-form'),null);
  app.s.ready = true;
  for (const busy of [true, false]) {
   app.s.busy = busy;
   app.render();
   const button = document.querySelector('[data-action="google"]');
   assert.equal(button.textContent.trim(), 'Continue with Google');
   assert.equal(button.disabled, busy);
   const style = window.getComputedStyle(button);
   const rgb = value => {
    if (!value.startsWith('#')) return value.match(/\d+/g)?.map(Number);
    const hex = value.slice(1);
    const channels = hex.length === 3 ? [...hex].map(digit => digit + digit) : hex.match(/../g);
    return channels.map(channel => parseInt(channel, 16));
   };
   assert.deepEqual(rgb(style.color), busy ? [70,77,73] : [31,31,31]);
   assert.deepEqual(rgb(style.backgroundColor), busy ? [244,246,244] : [255,255,255]);
  }
 }
});
test('registration errors stay visible in the form and preserve the entered account details',async t=>{
 const app=await setup(t);app.s.mode='live';app.s.auth.register=true;app.render();
 app.backend.email=async()=>{throw Object.assign(new Error('disabled'),{code:'auth/operation-not-allowed'});};
 document.getElementById('auth-name').value='Safari Student';document.getElementById('auth-email').value='safari@example.com';document.getElementById('auth-password').value='good-password-123';
 await app.onSubmit({target:document.getElementById('auth-form'),preventDefault(){}});
 assert.match(document.querySelector('#auth-form [role="alert"]').textContent,/currently unavailable/);assert.equal(document.getElementById('auth-email').value,'safari@example.com');assert.equal(app.s.busy,false);
});
test('an invalid PDF displays a persistent message and keeps the previous valid selection',async t=>{
 const app=await setup(t);await app.backend.login(false);app.go('request');await app.pick(await selectedFile(2));const id=app.s.draft.id;
 const invalid=new Blob(['not a PDF file']);invalid.name='wrong.pdf';await app.pick(invalid);
 assert.equal(app.s.draft.id,id);assert.match(document.querySelector('.request-error').textContent,/valid PDF/);assert.equal(app.s.fileReading,false);
});
test('a stalled file read times out and lets the customer choose a file again', async t => {
 const app = await setup(t);
 await app.backend.login(false);
 app.go('request');
 t.mock.timers.enable({apis: ['setTimeout']});
 let reading;
 const started = new Promise(resolve => { reading = resolve; });
 const stalled = await selectedFile();
 stalled.name = 'Cloud slides.pdf';
 stalled.arrayBuffer = () => { reading(); return new Promise(() => {}); };
 const prepared = app.pick(stalled);
 await started;
 assert.match(document.querySelector('.upload [role="status"]').textContent, /Reading file · File 1 of 1/);
 t.mock.timers.tick(20_000);
 await prepared;
 assert.equal(app.s.busy, false);
 assert.match(document.querySelector('.request-error').textContent, /took too long.*Download it to your device/);
 assert.equal(document.getElementById('pdf-input').disabled, false);
 await app.pick(await selectedFile(2));
 assert.equal(app.s.draft.pdf.pages, 2);
});
test('canceling a slow replacement preserves the previous PDF even if the read finishes later', async t => {
 const app = await setup(t);
 await app.backend.login(false);
 app.go('request');
 await app.pick(await selectedFile(2));
 const initial = app.s.draft;
 const replacement = await selectedFile(4);
 const bytes = await replacement.arrayBuffer();
 let finish, reading;
 const started = new Promise(resolve => { reading = resolve; });
 replacement.arrayBuffer = () => new Promise(resolve => { finish = resolve; reading(); });
 const prepared = app.pick(replacement);
 await started;
 await app.onClick({target: document.querySelector('[data-action="cancel-preparation"]'), preventDefault() {}});
 await prepared;
 assert.equal(app.s.busy, false);
 assert.equal(app.s.draft, initial);
 assert.equal(document.querySelector('.request-error'), null);
 finish(bytes);
 await new Promise(resolve => setImmediate(resolve));
 assert.equal(app.s.draft, initial);
});
test('a stalled draft backup does not keep a ready PDF locked', async t => {
 const app = await setup(t);
 await app.backend.login(false);
 app.go('request');
 const database = await db.database();
 const original = database.transaction;
 t.mock.timers.enable({apis: ['setTimeout']});
 let saving, aborted = false;
 const started = new Promise(resolve => { saving = resolve; });
 database.transaction = function(stores, mode) {
  if (!stores.includes('files') || mode !== 'readwrite') return original.call(this, stores, mode);
  return {
   objectStore: () => ({put: saving}),
   abort() { aborted = true; this.onabort(); }
  };
 };
 t.after(() => { database.transaction = original; });
 const prepared = app.pick(await selectedFile());
 await started;
 t.mock.timers.tick(5_000);
 await prepared;
 assert.equal(aborted, true);
 assert.equal(app.s.busy, false);
 assert.match(document.querySelector('.draft-warning').textContent, /Keep this tab open/);
 assert.equal(document.querySelector('[data-action="review"]').disabled, false);
});
test('a local storage failure keeps a valid PDF selected in memory',async t=>{
 const app=await setup(t);await app.backend.login(false);app.go('request');const database=await db.database(),original=database.transaction;
 database.transaction=function(stores,...rest){if(Array.isArray(stores)&&stores.includes('files'))throw new Error('Quota exceeded');return original.call(this,stores,...rest);};
 try{await app.pick(await selectedFile(2));assert.equal(app.s.draft.pdf.pages,2);assert.match(document.querySelector('.draft-warning').textContent,/Keep this tab open/);assert.equal(document.querySelector('[data-action="review"]').disabled,false);}finally{database.transaction=original;}
});

test('Google profile photos appear in the header and Account with a safe initials fallback',async t=>{
 const app=await setup(t);await app.backend.login(false);
 app.s.session={...app.s.session,photoUrl:'https://lh3.googleusercontent.com/profile-photo',provider:'google'};app.render();
 assert.ok(document.querySelector('.top-actions .user-avatar img.profile-photo'));
 app.go('account');assert.ok(document.querySelector('.profile-avatar img.profile-photo'));
 const photo=document.querySelector('.profile-avatar img');photo.dispatchEvent(new window.Event('error'));
 assert.equal(document.querySelector('.profile-avatar img'),null);assert.match(document.querySelector('.profile-avatar').textContent,/A/);
});
test('a profile photo cannot inject markup or use an untrusted URL',async t=>{
 const app=await setup(t);await app.backend.login(false);
 for(const photoUrl of ['javascript:alert(1)','https://googleusercontent.com.evil.example/picture','https://user:password@lh3.googleusercontent.com/picture']){
  app.s.session={...app.s.session,photoUrl};app.go('account');assert.equal(document.querySelector('.profile-avatar img'),null);
 }
});

test('pickup estimates are admin-only, survive refresh, and preserve quoted costs',async t=>{
 const app=await setup(t);await app.backend.login(false);await assert.rejects(()=>app.backend.setPickupTime('sample-1042',Date.now()+60000),/Only the shop/);
 await app.backend.login(true);const total=app.s.orders.find(o=>o.id==='sample-1042').estimatedCost;await app.backend.setPickupTime('sample-1042',Date.now()+1800000);
 await app.backend.login(false);app.go('detail','sample-1042');assert.match(document.body.textContent,/Estimated ready/);assert.equal(app.s.orders.find(o=>o.id==='sample-1042').estimatedCost,total);
});
test('a private, one-time pickup code and counter payment appear to their participants', async t => {
 const app = await setup(t);
 const click = action => app.onClick({target:document.querySelector(`[data-action="${action}"]`),preventDefault(){}});
 const settle = async condition => {
  for (let rounds = 0; rounds < 50 && !condition(); rounds++) await new Promise(resolve=>setTimeout(resolve,5));
  assert.ok(condition());
 };
 await app.backend.login(true);
 await app.backend.transition('sample-1042','Ready for Pickup');
 await app.backend.login(false);
 app.go('detail','sample-1042');
 await settle(() => document.querySelector('.pickup-secret'));
 const lead = document.querySelector('.detail-grid > .stack').firstElementChild;
 assert.ok(lead.classList.contains('customer-order-lead'));
 assert.ok(lead.querySelector('.pickup-secret'));
 assert.match(lead.querySelector('.pickup-destination').textContent,/View location/);
 const code = document.querySelector('.pickup-secret').textContent;
 assert.match(code, /^[A-Z2-9]{8}$/);
 assert.equal(document.querySelector('.collection-pass'), null);
 await app.backend.login(true);
 app.go('detail','sample-1042');
 assert.equal(document.querySelector('.pickup-secret'), null);
 app.status('Completed');
 const input = document.getElementById('collection-code');
 input.value = (code[0] === 'A' ? 'B' : 'A') + code.slice(1);
 app.onInput({target:input});
 await click('collect-confirm');
 assert.equal(app.s.orders.find(o=>o.id==='sample-1042').status,'Ready for Pickup');
 input.value = code.toLowerCase();
 app.onInput({target:input});
 await click('collect-confirm');
 assert.equal(app.s.orders.find(o=>o.id==='sample-1042').status,'Completed');
 assert.equal(document.querySelector('[data-action="pickup-payment"]'),null);
 await settle(() => document.querySelector('.pickup-detail-card')?.textContent.includes('Paid at pickup'));
 await app.backend.login(false);
 app.go('detail','sample-1042');
 await settle(() => document.querySelector('.pickup-detail-card')?.textContent.includes('₱48.00'));
});

test('staff history opens separately, filters closed orders, and loads older pages', async t => {
 const app = await setup(t);
 await app.backend.login(true);
 const base = app.s.orders[0];
 const createdAt = Date.UTC(2026, 11, 1, 4);
 const archived = Array.from({length: 27}, (_, i) => ({
  ...base, id: 'old-' + i, fileName: 'Archived ' + i + '.pdf',
  createdAt: createdAt - i * 1000, status: ['Completed', 'Rejected', 'Cancelled'][i % 3]
 }));
 const active = {...base, id: 'live-job', fileName: 'Live job.pdf', status: 'Printing'};
 app.baseOrders = app.s.orders = [active, ...archived];
 app.go('orders');
 assert.match(document.querySelector('a[href="#history"]').textContent, /History/);
 assert.equal(document.querySelectorAll('#orders-list .order-card').length, 1);
 assert.doesNotMatch(document.getElementById('orders-list').textContent, /Archived/);

 app.go('history');
 for (let i = 0; !app.history.searched && i < 30; i++) await new Promise(resolve => setTimeout(resolve, 0));
 assert.equal(document.querySelector('h1').textContent, 'Print history');
 assert.equal(document.querySelectorAll('.history-results a').length, 25);
 assert.equal(document.querySelector('.history-results a').getAttribute('href'), '#detail/old-0/history');
 assert.doesNotMatch(document.querySelector('.history-results').textContent, /Live job/);
 const click = selector => app.onClick({target: document.querySelector(selector), preventDefault() {}});
 await click('[data-action="history-more"]');
 assert.equal(document.querySelectorAll('.history-results a').length, 27);
 assert.equal(Boolean(document.querySelector('[data-action="history-more"]')), false);

 history.replaceState(null, '', '#detail/old-26/history');
 app.routeFromHash();
 app.render();
 assert.match(document.querySelector('[data-action="back"]').textContent, /Back to history/);
 await click('[data-action="back"]');
 assert.equal(document.querySelectorAll('.history-results a').length, 27);

 const from = document.getElementById('history-from');
 from.value = '2026-12-02';
 app.onInput({target: from});
 await app.onSubmit({target: document.getElementById('history-search'), preventDefault() {}});
 assert.match(document.querySelector('.history-results').textContent, /No matching orders/);
});

test('order history can find a request by its full ID', async t => {
 const app=await setup(t);await app.backend.login(false);app.go('history');
 const field=document.getElementById('history-id');
 field.value='sample-1042';
 app.onInput({target:field});
 await app.onSubmit({target:document.getElementById('history-search'),preventDefault(){}});
 assert.equal(document.querySelectorAll('.history-results a').length, 1);
 assert.match(document.querySelector('.history-results a').getAttribute('href'), /sample-1042/);
});

test('a chat keeps recent messages visible and loads earlier messages on request', async t => {
 const app=await setup(t);await app.backend.login(false);
 await db.transact(['settings'], tx=>{
  const settings=tx.objectStore('settings');
  for(let i=0;i<102;i++) settings.put({id:'history-chat-'+i,thread:'orders/sample-1042',senderId:'demo-student',senderRole:'Customer',text:'Message '+i,createdAt:i+1});
 });
 app.go('order-messages','sample-1042');
 for(let attempt=0;attempt<50&&!document.querySelector('[data-action="messages-more"]');attempt++)
  await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(document.querySelectorAll('.service-messages li').length,100);
 await app.onClick({target:document.querySelector('[data-action="messages-more"]'),preventDefault(){}});
 assert.equal(document.querySelectorAll('.service-messages li').length,102);
 assert.match(document.querySelector('.service-messages li').textContent,/Message 0/);
});

test('repeat printing prepares a new color draft using current prices without changing the original order',async t=>{
 const app=await setup(t);await app.backend.login(false);const order=app.s.orders.find(o=>o.id==='sample-1042'),before=app.s.orders.length;
 await app.backend.login(true);await app.backend.saveSettings({...app.s.settings,rates:{bw:5,color:15,legalExtra:2}});await app.backend.login(false);
 await app.prepareReorder(order);app.render();assert.equal(app.s.route,'request');assert.notEqual(app.s.draft.id,order.id);assert.equal(app.s.orders.length,before);assert.equal(app.s.draft.pdf.pages,12);assert.equal(app.s.draft.options.color,true);assert.equal(order.options.color,false);assert.equal(document.getElementById('summary-total').textContent,'₱360.00');
});
test('a failed repeat download preserves the unfinished draft',async t=>{
 const app=await setup(t);await app.backend.login(false);await app.pick(await selectedFile(2));const id=app.s.draft.id;app.backend.bytes=async()=>{throw new Error('Offline');};
 await assert.rejects(()=>app.prepareReorder(app.s.orders[0]),/Offline/);assert.equal(app.s.draft.id,id);assert.equal(app.s.draft.pdf.pages,2);
});

test('restoring a legacy draft preserves its print mode and rate with the color switch removed', async t => {
 const app = await setup(t);
 await app.backend.login(false);
 app.go('request');
 await app.pick(await selectedFile(2));
 const draft = app.s.draft;
 draft.options.color = false;
 assert.equal(await app.saveDraft(true),true);
 app.s.draft = { ...draft, pdf:null, file:null, options:defaults() };
 await app.loadDraft();
 app.render();
 assert.equal(app.s.draft.id,draft.id);
 assert.equal(app.s.draft.options.color,false);
 assert.equal(document.querySelector('[data-print-field="color"]'),null);
 assert.equal(document.getElementById('summary-total').textContent,'₱4.00');
});

test("confirming rates keeps requests paused", async t => {
  const app = await setup(t);
  await app.backend.login(true);
  await app.backend.saveSettings({ ...app.s.settings, acceptingOrders:false });
  app.go("settings");
  const checkbox = document.getElementById("shop-ratesConfirmed");
  checkbox.checked = true;
  app.onInput({ target:checkbox });
  await app.onSubmit({ target:document.getElementById("shop-form"), preventDefault() {} });
  assert.equal(app.s.settings.ratesConfirmed, true);
  assert.equal(app.s.settings.acceptingOrders, false);
});

test("a quoted request shows the confirmed amount and approval action", async t => {
  const app = await setup(t);
  await app.backend.login(true);
  await app.backend.reviewOrder("sample-1043", "quote", -1, { quote:45, note:"Quote from the shop" });
  await app.backend.login(false);
  app.go("detail", "sample-1043");
  const summary = document.querySelector(".customer-order-lead");
  assert.match(summary.querySelector(".review-panel").textContent, /₱45\.00/);
  assert.match(summary.textContent, /Quote from the shop/);
  assert.ok(summary.querySelector('[data-action=decline-quote]'));
  assert.equal(document.body.textContent.match(/₱45\.00/g).length, 1);
  assert.equal(document.querySelector('[data-action=review-price]'), null);
  await app.onClick({ target:document.querySelector('[data-action=approve-quote]'), preventDefault() {} });
  await app.onClick({ target:document.querySelector('[data-action=confirm]'), preventDefault() {} });
  assert.equal(app.s.orders.find(o=>o.id==="sample-1043").review.stage, "approved");
});

test("slides per side are reflected in the estimate, review and stored PDF", async t => {
 const app = await setup(t);
 await app.backend.login(false);
 app.go("request");
 await app.pick(await selectedFile(12));
 const id = app.s.draft.id;
 const layout = document.getElementById("slides-per-side");
 assert.deepEqual([...layout.options].map(option => Number(option.value)), [1,2,4,6,9]);
 layout.value = '4';
 app.onInput({target:layout});
 assert.equal(document.getElementById('summary-total').textContent, '₱30.00');
 assert.match(document.getElementById('summary-formula').textContent, /3 printed sides/);
 app.review();
 assert.match(document.querySelector("#modal-root").textContent, /Slides per side4 · 3 printed sides per copy/);
 await app.onClick({target:document.querySelector('[data-action="confirm"]'),preventDefault(){}});
 const order = app.s.orders.find(order => order.id === id);
 assert.equal(order.options.pages, 3);
 assert.equal(order.estimatedCost, 30);
 assert.equal(order.fileName, 'iPhone (4 slides per side).pdf');
 const {openPdf} = await import('../src/pdf.mjs');
 const doc = await openPdf(await app.backend.bytes(order));
 try { assert.equal(doc.numPages, 3); } finally { await doc.destroy(); }
});
test("custom sizes and additional files use a shop quote and keep separate print choices", async t => {
 const app = await setup(t);
 await app.backend.login(false);
 app.go("request");
 await app.pick(await selectedFile(2));
 const input = (id,value) => {
  const target = document.getElementById(id);
  assert.ok(target, id);
  target.value = value;
  app.onInput({target});
 };
 input("paper-size","Custom");
 assert.equal(document.querySelector('[data-action="review"]').disabled,true);
 input("paper-width","203");
 input("paper-height","330");
 assert.equal(document.getElementById("summary-paper").textContent,"203 × 330 mm (custom)");
 assert.equal(document.getElementById("summary-total").textContent,"Shop quote");
 const file = await selectedFile(3);
 file.name = "Cover.pdf";
 await app.pickFiles([file], true);
 input("file-0-paper","A3");
 input("file-0-slidesPerSide","2");
 input("file-0-copies","0");
 assert.equal(document.querySelector('[data-action="review"]').disabled,true);
 input("file-0-copies","2");
 const id = app.s.draft.id;
 app.review();
 assert.match(document.querySelector("#modal-root").textContent,/Cover\.pdf/);
 await app.onClick({target:document.querySelector('[data-action="confirm"]'),preventDefault(){}});
 const saved = app.s.orders.find(order=>order.id===id);
 assert.equal(saved.options.paper,"Custom 203x330 mm");
 assert.equal(saved.attachments[0].options.paper,"A3");
 assert.equal(saved.attachments[0].options.pages,2);
 assert.equal(saved.attachments[0].fileName,"Cover (2 slides per side).pdf");
 assert.equal(saved.attachments[0].options.copies,2);
 assert.equal(saved.review.stage,"submitted");
});

test("shop queue separates orders waiting on the student from work staff can act on", async t => {
 const app = await setup(t);
 await app.backend.login(true);
 app.go("orders");
 const label = id => document.querySelector(`button.order-card[data-id="${id}"] .status-cell`)?.textContent.trim();
 assert.equal(label("sample-1043"),"Review & accept");
 assert.equal(document.querySelector('.service-priorities a[href="#detail/sample-1043"]'),null);
 await app.backend.reviewOrder("sample-1043","quote",-1,{quote:42});
 app.go("orders");
 assert.equal(label("sample-1043"),"Awaiting price approval");
 assert.ok(document.querySelector('[aria-label="Waiting for response"] [data-id="sample-1043"]'));
 assert.ok(document.querySelector('[aria-label="Printing"] [data-id="sample-1042"]'));
 const submitted = {...app.s.orders.find(order=>order.id==="sample-1043"),id:"pending-quote",review:{stage:"submitted",version:0}};
 app.s.orders = [...app.s.orders,submitted];
 app.render();
 assert.equal(label("pending-quote"),"Needs quote");
 assert.ok(document.querySelector('.service-priorities a[href="#detail/pending-quote"]'));
});

test('customers see aggregate workload while the header syncs without a refresh icon',async t=>{
 const app=await setup(t);await app.backend.login(false);
 const queue=document.querySelector('.queue-status-card');
 assert.match(queue.textContent,/Shop queue/);
 assert.match(queue.textContent,/0 waiting/);
 assert.match(queue.textContent,/1 printing/);
 assert.equal(document.querySelector('.topbar [data-action="refresh"]'),null);
 app.go('request');
 assert.ok(document.querySelector('.queue-status-card'));
});
test('Account distinguishes shop staff from the PrintEase admin and shows the management button when available',async t=>{
 const app=await setup(t);await app.backend.login(false);app.go('account');
 const profile=()=>document.querySelector('.account-grid>section');
 assert.equal(profile().querySelector('.badge'),null);
 await app.backend.login(true);app.go('account');
 app.s.shopsAvailable=true;
 app.render();
 assert.equal(profile().querySelector('.badge').textContent,'Shop Staff');
 assert.equal(profile().querySelector('[data-action="open-shops"]').textContent,'Your shop details');
 app.s.session.manageShops=true;
 app.s.settings={...app.s.settings,name:'Gigaprint Alangilan Batangas'};
 app.render();
 assert.equal(profile().querySelector('.badge').textContent,'PrintEase Admin');
 assert.equal(document.querySelector('.admin-directory-panel [data-action="open-shops"]').textContent,'Manage printing shops');
 assert.equal(document.querySelector('.sidebar .directory-shortcut').getAttribute('href'),'#shops');
 assert.doesNotMatch(document.querySelector('.account-grid').textContent,/Gigaprint/);
 assert.doesNotMatch(document.querySelector('.sidebar').textContent,/Gigaprint/);
 app.s.shopsAvailable=false;
 app.render();
 assert.equal(profile().querySelector('.badge').textContent,'PrintEase Admin');
 assert.equal(profile().querySelector('[data-action="open-shops"]'),null);
});
test('customer Account groups each active shop with its own collapsible rates',async t=>{
 const app=await setup(t);
 await app.backend.login(false);
 const id='aaaaaaaa-0000-4000-a000-aaaaaaaaaaaa';
 app.s.shopsAvailable=true;
 app.backend.shops=async()=>[
  {...app.s.settings,id,name:'Gigaprint',rates:{bw:8,color:12,legalExtra:3},ratesConfirmed:true},
  {...app.s.settings,id:'archived',name:'Archived Print Shop',archived:true}
 ];
 app.go('account');
 await new Promise(resolve=>setTimeout(resolve,0));
 const cards=()=>[...document.querySelectorAll('.account-shops .shop-card')];
 assert.deepEqual(cards().map(card=>card.querySelector('h3').textContent),['Nano Print Alangilan','Gigaprint']);
 assert.equal(document.querySelector('.account-grid > .card .price-line'),null);
 const rates=()=>cards().map(card=>card.querySelector('details.shop-rates'));
 assert.ok(rates().every(group=>!group.open));
 assert.match(rates()[1].textContent,/₱12\.00 \/ side/);
 assert.doesNotMatch(rates()[0].textContent,/₱12\.00/);
 rates()[1].open=true;
 app.render();
 assert.deepEqual(rates().map(group=>group.open),[false,true]);
});
test('new messages alert the customer and staff after their unread lists load',async t=>{
 const app=await setup(t);
 const activity={id:'incoming',kind:'orders',shopAt:200,customerAt:0};
 await app.backend.login(false);
 Object.assign(app.services,{activityLoaded:false,activity:[],reads:new Map()});
 app.services.receiveActivity([{...activity,shopAt:100}]);
 assert.doesNotMatch(document.getElementById('toast').textContent,/New message/);
 app.services.receiveActivity([activity]);
 assert.match(document.getElementById('toast').textContent,/New message from your print shop/);
 await app.backend.login(true);
 Object.assign(app.services,{activityLoaded:false,activity:[],reads:new Map()});
 app.services.receiveActivity([]);
 app.services.receiveActivity([{...activity,shopAt:0,customerAt:200}]);
 assert.match(document.getElementById('toast').textContent,/New customer message/);
});
test('customer alerts track messages from another shop without replaying old ones',async t=>{
 const app=await setup(t);
 await app.backend.login(false);
 const id='aaaaaaaa-0000-4000-a000-aaaaaaaaaaaa';
 const entry={};
 const rows=time=>[{id:'job',kind:'orders',shopAt:{toMillis:()=>time}}];
 app.inbox.names=new Map([[id,'Gigaprint']]);
 const alerts=[];
 app.toast=text=>alerts.push(text);
 app.inbox.receiveShopActivity(id,entry,rows(100));
 app.inbox.receiveShopActivity(id,entry,rows(100));
 app.inbox.receiveShopActivity(id,entry,rows(200));
 assert.deepEqual(alerts,['New message from Gigaprint. Open Orders to view it.']);
 assert.equal(entry.activity.get('job'),200);
});
test('one pickup alert preference links eligible requests across shops and opens the notification shop', async t=>{
 const app=await setup(t);
 await app.backend.login(false);
 const giga='aaaaaaaa-0000-4000-a000-aaaaaaaaaaaa';
 const another='bbbbbbbb-0000-4000-a000-bbbbbbbbbbbb';
 Object.assign(app.s,{scopedPushAvailable:true,scopedServicesAvailable:true,shopId:''});
 app.directory.sync=()=>{};
 app.directory.rows=[{id:''},{id:giga},{id:another}];
 const links=[];
 app.backend.enrollPickupRecipient=async(id,request)=>{links.push([id,request]);return id===giga||!!request;};
 assert.deepEqual(app.syncPickupRecipients(),[]);
 app.s.push={enabled:true};
 await Promise.all(app.syncPickupRecipients());
 await Promise.all(app.syncPickupRecipients());
 assert.deepEqual(links,[[giga,null],[another,null]]);
 await app.enrollPickupRecipient(another,{kind:'serviceRequests',id:'service-job'});
 assert.deepEqual(links.at(-1),[another,{kind:'serviceRequests',id:'service-job'}]);
 app.backend.selectShop=async id=>{app.s.shopId=id;};
 history.replaceState(null,'','#pickup/'+giga+'/detail/job');
 app.routeFromHash();
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(app.s.shopId,giga);
 assert.equal(app.s.route,'detail');
 assert.equal(app.s.selected,'job');
 history.replaceState(null,'','#pickup/nano/detail/job');
 app.routeFromHash();
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(app.s.shopId,'');
 assert.equal(app.s.route,'detail');
});
test('PrintEase admin can transfer and remove staff from the shop directory', async t=>{
 const app=await setup(t);
 await app.backend.login(true);
 const id='bbbbbbbb-0000-4000-a000-bbbbbbbbbbbb';
 app.s.session.manageShops=true;
 Object.assign(app.s,{shopsAvailable:true,nanoStaffAvailable:true,staffManagementAvailable:true});
 app.backend.shops=async()=>[{...app.s.settings,id,name:'Gigaprint'}];
 app.backend.staffForShop=async shopId=>shopId===''?[{uid:'staff-123',name:'Jamie'}]:[];
 const changes=[];
 app.backend.changeStaffShop=async (...args)=>{changes.push(args);};
 app.go('shops');
 const click=selector=>app.onClick({target:document.querySelector(selector),preventDefault(){}});
 await click('[data-action="manage-staff"][data-id=""]');
 assert.match(document.querySelector('.staff-panel').textContent,/Jamie/);
 const form=document.querySelector('.staff-transfer');
 form.elements.namedItem('destination').value=id;
 await app.onSubmit({target:form,preventDefault(){}});
 assert.match(document.querySelector('dialog').textContent,/Nano Print Alangilan to Gigaprint/);
 await click('[data-action="confirm"]');
 await click('[data-action="remove-staff"]');
 await click('[data-action="confirm"]');
 assert.deepEqual(changes,[['staff-123','',id],['staff-123','']]);
});
test('scoped shop staff get the same queue shortcuts and service entry as Nano',async t=>{
 const app=await setup(t);
 await app.backend.login(true);
 app.pickup.sync=()=>{};
 const shopId='bbbbbbbb-0000-4000-a000-bbbbbbbbbbbb';
 Object.assign(app.s,{
  mode:'live', shopId, scopedServicesAvailable:true, shopAlertsAvailable:true,
  settings:{...app.s.settings,name:'Gigaprint Alangilan Batangas'}
 });
 app.go('orders');
 const queue=document.querySelector('#main');
 assert.match(queue.textContent,/Gigaprint Alangilan Batangas/);
 assert.match(queue.querySelector('.service-inbox').textContent,/Needs reply/);
 assert.deepEqual([...queue.querySelectorAll('.service-priorities h2')].map(title=>title.firstChild.textContent.trim()),
  ['Needs quote','Ready for pickup']);
 assert.equal(queue.querySelector('.service-entry a').getAttribute('href'),'#services');
 app.s.scopedServicesAvailable=false;
 app.render();
 assert.match(document.querySelector('.service-entry').textContent,/latest Firestore rules/);
 assert.equal(document.querySelector('.service-entry a'),null);
});
test('staff queue shortcuts show the oldest activity first and use Philippine timestamps',async t=>{
 const app=await setup(t);
 await app.backend.login(true);
 const oldest=Date.UTC(2026,10,30,23);
 const latest=oldest+3600000;
 const state={...app.s,orders:[
  {id:'print-ready',fileName:'Ready.pdf',studentName:'Alex',status:'Ready for Pickup',createdAt:oldest-1,updatedAt:latest},
  {id:'print-first',fileName:'First.pdf',studentName:'Sam',status:'Pending',review:{stage:'submitted'},createdAt:oldest},
  ...Array.from({length:6},(_,i)=>({id:'print-'+i,fileName:'Later.pdf',status:'Pending',review:{stage:'submitted'},createdAt:latest+i}))
 ]};
 const desk={enhanced:true,priorityRows:[
  {id:'service-quote',service:'scan',status:'Submitted',createdAt:{toMillis:()=>latest},customerName:'Jules'},
  {id:'service-ready',service:'scan',status:'Ready for pickup',createdAt:oldest,updatedAt:{toMillis:()=>oldest},customerName:'Jules'},
  {id:'service-undated',service:'scan',status:'Ready for pickup',customerName:'Jamie'}
 ],unread:[
  {id:'print-ready',kind:'orders',customerAt:latest},
  {id:'service-ready',kind:'serviceRequests',customerAt:{toMillis:()=>oldest}}
 ]};
 const panel=document.createElement('div');
 panel.innerHTML=inboxView(state,desk)+adminPriorities(state,desk);
 const [replies,quote,ready]=panel.querySelectorAll('section');
 const links=card=>[...card.querySelectorAll('.queue-priority-row a')].map(a=>a.getAttribute('href'));
 assert.deepEqual(links(replies),['#service-detail/service-ready','#order-messages/print-ready']);
 assert.equal(links(quote)[0],'#detail/print-first');
 assert.equal(links(quote).length,6);
 assert.match(quote.textContent,/Submitted Dec 1, 2026, 7:00 AM/);
 assert.equal(quote.querySelector('time').getAttribute('datetime'),new Date(oldest).toISOString());
 assert.deepEqual(links(ready),['#service-detail/service-ready','#detail/print-ready','#service-detail/service-undated']);
 assert.match(ready.textContent,/Marked ready Dec 1, 2026, 7:00 AM/);
 assert.match(ready.textContent,/Time unavailable/);
});
test('PrintEase admins can manage both shops with the queue hidden',async t=>{
 const app=await setup(t);
 await app.backend.login(true);
 app.s.session.manageShops=true;
 app.s.shopsAvailable=true;
 const id='bbbbbbbb-0000-4000-a000-bbbbbbbbbbbb';
 const shop={...app.s.settings,id,name:'Gigaprint'};
 app.backend.shops=async()=>[shop];
 app.render();
 app.go('orders');
 assert.equal(app.s.route,'home');
 assert.equal(Boolean(document.querySelector('nav a[href="#orders"]')),false);
 assert.ok(document.querySelector('nav a[href="#shops"]'));
 history.replaceState(null,'','#orders');
 app.routeFromHash();
 assert.equal(app.s.route,'home');
 app.go('shops');
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.ok(document.querySelector('[data-action="edit-shop"][data-id=""]'));
 assert.ok(document.querySelector(`[data-action="edit-shop"][data-id="${id}"]`));
 assert.equal(document.querySelector('.order-card'),null);
});
test('desktop queue keeps its selected PDF and filter when staff return from the request',async t=>{
 const app=await setup(t);
 await app.backend.login(true);
 app.s.queueDesktop=true;
 let loaded=null;
 app.queuePreview.sync=(container,key,load,options)=>{
  loaded=options;
  container.parentElement.querySelector('[data-action="queue-print"]').disabled=false;
 };
 let prints=0;
 app.queuePreview.print=()=>{prints++;};
 const click=selector=>app.onClick({target:document.querySelector(selector),preventDefault(){}});
 app.go('orders');
 await click('[data-filter="Active"]');
 const button=document.querySelector('.queue-workbench [data-action="order"]');
 const id=button.dataset.id;
 await app.onClick({target:button,preventDefault(){}});
 assert.equal(app.s.route,'orders');
 assert.equal(app.s.queueSelection,id);
 assert.equal(loaded,app.s.orders.find(order=>order.id===id).options);
 assert.match(document.querySelector('.queue-workspace').textContent,/Selected pages/);
 await click('[data-action="queue-print"]');
 assert.equal(prints,1);
 await click('[data-action="queue-open-request"]');
 assert.equal(app.s.route,'detail');
 app.go('orders');
 assert.equal(app.s.filter,'Active');
 assert.equal(app.s.queueSelection,id);
});
test('the mobile Orders view filters shops without changing the active order destination',async t=>{
 const app=await setup(t);
 await app.backend.login(false);
 const shopId='bbbbbbbb-0000-4000-a000-bbbbbbbbbbbb';
 const order=app.s.orders[0];
 Object.assign(app.s,{mode:'live',shopsAvailable:true,shopId:''});
 app.pickup.sync=()=>{};
 app.inbox.sync=()=>{};
 app.inbox.acknowledge=()=>{};
 app.inbox.names=new Map([['','Nano Print Alangilan'],[shopId,'Gigaprint']]);
 app.inbox.uid=app.s.session.uid;
 app.inbox.scopes.set(shopId,{
  orders:[{...order,fileName:'Slides at Gigaprint.pdf',status:'Ready for Pickup'}],
  activity:new Map([[order.id,Date.now()]]),
  stop(){}
 });
 app.backend.selectShop=async id=>{
  assert.equal(id,shopId);
  Object.assign(app.s,{shopId,orders:app.inbox.scopes.get(shopId).orders});
 };
 window.happyDOM.setViewport({width:390,height:844});
 app.go('orders');
 const cards=()=>[...document.querySelectorAll('.inbox-order-card')];
 assert.equal(document.querySelector('#main a[href="#services"]').textContent,'Service requests');
 assert.ok(cards().some(card=>card.dataset.shopId===''));
 assert.ok(cards().some(card=>card.dataset.shopId===shopId));
 assert.match(document.querySelector('.bottom-nav .nav-count').textContent,/1/);
 const select=document.querySelector('#order-shop-filter');
 select.focus();
 select.value=shopId;
 app.onInput({target:select,type:'change'});
 assert.equal(document.activeElement.id,'order-shop-filter');
 assert.equal(app.s.shopId,'');
 assert.equal(cards().length,1);
 assert.match(cards()[0].textContent,/New message/);
 await app.onClick({target:cards()[0],preventDefault(){}});
 assert.equal(app.s.shopId,shopId);
 assert.equal(app.s.route,'detail');
});
test('the top picker accepts a batch and keeps print settings close to each file',async t=>{
 const app=await setup(t);await app.backend.login(false);app.go('request');
 const picker=document.querySelector('#pdf-input');
 assert.equal(picker.multiple,true);
 const first=await selectedFile(2),second=await selectedFile(3),third=await selectedFile(4);
 first.name='Report.pdf';second.name='Notes.pdf';third.name='Cover.pdf';
 Object.defineProperty(picker,'files',{value:[first,second]});
 await app.onInput({target:picker,type:'change'});
 assert.equal(app.s.draft.attachments[0].pdf.name,'Notes.pdf');
 const add=document.querySelector('#attachment-input');
 assert.equal(add.multiple,true);
 assert.equal(add.closest('.step'),document.querySelector('#pdf-input').closest('.step'));
 Object.defineProperty(add,'files',{value:[third]});
 await app.onInput({target:add,type:'change'});
 assert.equal(app.s.draft.attachments.length,2);
 assert.equal(document.querySelector('#attachment-input'),null);
 assert.doesNotMatch(document.querySelector('#main').textContent,/Additional files|Add another file/);
 const cards = [...document.querySelectorAll('.file-options')];
 const names = ['Report.pdf', 'Notes.pdf', 'Cover.pdf'];
 assert.deepEqual(cards.map(card => card.firstElementChild.querySelector('h3').textContent), names);
 assert.deepEqual(cards.map(card => document.getElementById(card.getAttribute('aria-labelledby')).textContent), names);
 assert.deepEqual(cards.map(card => [...card.querySelectorAll('[data-print-field]')].map(field => field.dataset.printField)),
   Array(3).fill(['ranges', 'paper', 'slidesPerSide', 'actualSize', 'copies', 'duplex']));
 assert.deepEqual(cards.map(card => card.querySelector('input[type=number]').id), ['copies', 'file-0-copies', 'file-1-copies']);
 for (const [id, value] of [['copies', '2'], ['file-0-copies', '3'], ['file-1-copies', '4']]) {
  const target = document.getElementById(id);
  target.value = value;
  app.onInput({target});
 }
 const duplex = document.getElementById('file-1-duplex');
 duplex.checked = true;
 app.onInput({target:duplex});
 const edit = (id, value) => {
  const target = document.getElementById(id);
  assert.ok(target, id);
  target.value = value;
  app.onInput({target});
 };
 assert.ok(document.getElementById('page-ranges').disabled);
 assert.ok(document.getElementById('file-0-ranges').disabled);
 assert.ok(document.getElementById('file-1-ranges').disabled);
 edit('file-1-paper', 'Custom');
 assert.ok(document.querySelector('[data-action="review"]').disabled);
 edit('file-1-paperWidth', '200');
 edit('file-1-paperHeight', '330');
 app.review();
 const reviewFiles = [...document.querySelectorAll('.review-request-files section')];
 assert.deepEqual(reviewFiles.map(file => file.querySelector('h3').textContent), names);
 assert.equal(document.activeElement, reviewFiles[0].querySelector('h3'));
 assert.deepEqual(reviewFiles.map(file => file.querySelector('dd').textContent),
   ['All 2 pages', 'All 3 pages', 'All 4 pages']);
 assert.deepEqual(reviewFiles.map(file => [...file.querySelectorAll('dd')].slice(2, 5).map(option => option.textContent)), [
  ['2', 'Color', 'Single-sided'],
  ['3', 'Color', 'Single-sided'],
  ['4', 'Color', 'Double-sided']
 ]);
 await app.onClick({target:document.querySelector('[data-action="confirm"]'),preventDefault(){}});
 const submitted = app.s.orders.find(order => order.fileName === names[0]);
 assert.equal(submitted.options.copies, 2);
 assert.equal(submitted.options.color, true);
 assert.equal(submitted.attachments[1].options.paper, 'Custom 200x330 mm');
 assert.deepEqual(submitted.attachments.map(({fileName,options}) => [fileName,options.copies,options.color,options.duplex]), [
  ['Notes.pdf',3,true,false], ['Cover.pdf',4,true,true]
 ]);
 app.go('orders');
 const shortcut=document.querySelector('.compact-action');
 assert.equal(shortcut.getAttribute('aria-label'),'New print request');
 assert.equal(shortcut.querySelectorAll('svg').length,1);
});
test('remove buttons promote the next file with its own settings and clear the last file', async t => {
 const app = await setup(t);
 await app.backend.login(false);
 app.go('request');
 const first = await selectedFile(1), second = await selectedFile(2), third = await selectedFile(3);
 first.name = 'Report.pdf';
 second.name = 'Notes.pdf';
 third.name = 'Cover.pdf';
 await app.pickFiles([first, second, third]);
 const copies = document.getElementById('file-0-copies');
 copies.value = '7';
 app.onInput({target: copies});
 const paper = document.getElementById('file-0-paper');
 paper.value = 'A3';
 app.onInput({target: paper});
 const remove = index => app.onClick({
  target: document.getElementById('remove-print-file-' + index),
  preventDefault() {}
 });
 assert.equal(document.getElementById('remove-print-file-0').getAttribute('aria-label'), 'Remove Report.pdf');
 await remove(0);
 assert.equal(app.s.draft.pdf.name, 'Notes.pdf');
 assert.equal(app.s.draft.options.pages, 2);
 assert.equal(document.getElementById('copies').value, '7');
 assert.equal(app.s.draft.options.paper, 'A3');
 assert.equal(document.querySelector('#paper-size option[selected]').value, 'A3');
 assert.match(document.getElementById('print-file-2').textContent, /Cover/);
 assert.equal((await db.get('settings', app.draftKey)).value.pdf.name, 'Notes.pdf');
 assert.equal((await db.get('files', app.draftKey)).blob.size, app.s.draft.file.size);
 await remove(1);
 assert.equal(document.querySelectorAll('.file-options [data-action="remove-print-file"]').length, 1);
 assert.ok(!document.getElementById('page-ranges').disabled);
 await remove(0);
 assert.equal(app.s.draft.pdf, null);
 assert.equal(await db.get('files', app.draftKey), undefined);
 assert.ok(document.querySelector('[data-action="review"]').disabled);
 assert.ok(document.getElementById('pdf-input').multiple);
});
test('applying a custom image size saves the updated file and preserves the draft ID',async t=>{
 const app=await setup(t);await app.backend.login(false);app.go('request');
 const {imagePdf}=await import('../src/print-file.mjs');
 await app.pick(new File([imagePdf(new Uint8Array([255,216,255,217]),600,300)],'Photo.pdf'));
 const id=app.s.draft.id;
 document.querySelector('#image-size-0').value='37';
 await app.onClick({target:document.querySelector('[data-action="resize-image"]'),preventDefault(){}});
 assert.equal(app.s.draft.id,id);assert.equal(app.s.draft.pdf.imagePercent,37);
 const stored=await db.get('files',app.draftKey);
 assert.match(await stored.blob.text(),/%PrintEaseImage 37/);
});
test('PDF preview scrolls through pages, jumps to a page, and releases distant canvases', async t => {
 const window = new Window();
 t.after(() => window.happyDOM.abort());
 const area = window.document.createElement('div');
 window.document.body.append(area);
 Object.defineProperty(area, 'clientHeight', {value: 400});
 Object.defineProperty(area, 'scrollHeight', {value: 4800});
 let current;
 const preview = mountPreviewPages(area, {
  pages: 8,
  initialPage: 1,
  async renderPage(page, canvas) {
   await Promise.resolve();
   canvas.width = 420;
   canvas.height = 600;
   return page === 8;
  },
  onPage(page, clipped) { current = {page, clipped}; }
 });
 t.after(() => preview.dispose());
 for (const [index, sheet] of [...area.children].entries()) {
  Object.defineProperty(sheet, 'offsetTop', {value: index * 600});
 }
 const settle = () => new Promise(resolve => setImmediate(resolve));
 await settle();
 assert.equal(area.children.length, 8);
 assert.equal(area.querySelector('[data-page="1"] canvas').getAttribute('aria-label'), 'Page 1 of 8');
 area.scrollTop = 600;
 area.dispatchEvent(new window.Event('scroll'));
 await settle();
 assert.equal(current.page, 2);
 assert.ok(area.querySelector('[data-page="2"] canvas'));
 preview.jump(8);
 await settle();
 assert.equal(area.scrollTop, 4200);
 assert.deepEqual(current, {page: 8, clipped: true});
 assert.equal(area.querySelector('[data-page="1"] canvas'), null);
 preview.dispose();
 area.scrollTop = 0;
 area.dispatchEvent(new window.Event('scroll'));
 assert.equal(current.page, 8);
});
test('shop print opens the PC print dialog with selected pages and keeps Download PDF available', async t => {
 const app = await setup(t);
 await app.backend.login(true);
 const order = app.s.orders[0];
 order.options = {
  ...order.options, paper: 'Letter', pages: 6, copies: 2, color: false, duplex: true,
  pageRanges: [{start:2,end:3},{start:5,end:5}]
 };
 app.go('detail', order.id);
 let release;
 app.backend.bytes = () => new Promise(resolve => { release = resolve; });
 const rendered = [];
 const context = {
  fillRect() {}, save() {}, beginPath() {}, rect() {}, clip() {}, restore() {},
  strokeRect() { assert.fail('Margin guides should not print'); }
 };
 window.HTMLCanvasElement.prototype.getContext = () => context;
 window.HTMLCanvasElement.prototype.toBlob = callback => callback(new Blob(['page'], {type:'image/jpeg'}));
 document.documentElement.dataset.theme = 'dark';
 let printCalls = 0;
 const append = document.body.append.bind(document.body);
 document.body.append = (...nodes) => {
  append(...nodes);
  for (const frame of nodes.filter(node => node.matches?.('iframe.print-frame'))) {
   frame.contentWindow.HTMLImageElement.prototype.decode = async () => {};
   frame.contentWindow.print = () => {
    printCalls++;
    const printDocument = frame.contentDocument;
    assert.deepEqual([...printDocument.querySelectorAll('img')].map(image => image.alt), ['PDF page 2','PDF page 3','PDF page 5']);
    assert.match(printDocument.head.textContent, /size: 612pt 792pt/);
    assert.match(printDocument.head.textContent, /size: 792pt 612pt/);
    assert.equal(document.querySelector('style[media="print"]'), null);
    assert.equal(document.documentElement.dataset.theme, 'dark');
   };
  }
 };
 window.print = () => assert.fail('Only the print document should open the dialog');
 const loading = app.onClick({target:document.querySelector('[data-action="order-preview"]'),preventDefault(){}});
 const print = document.querySelector('[data-action="preview-print"]');
 assert.equal(print.disabled, true);
 assert.equal(document.getElementById('pdf-download').textContent.trim(), 'Download PDF');
 app.pdfPreview.current.doc = {
  numPages: 6,
  async getPage(number) {
   return {
    getViewport: () => number === 3 ? {width: 792, height: 612} : {width: 612, height: 792},
    render() { rendered.push(number); return {promise: Promise.resolve(), cancel() {}}; }
   };
  },
  async destroy() {}
 };
 print.disabled = false;
 await app.onClick({target:print,preventDefault(){}});
 assert.equal(printCalls, 1);
 assert.deepEqual(rendered, [2,3,5]);
 assert.match(document.getElementById('print-job-status').textContent, /2 copies/);
 await app.onClick({target:print,preventDefault(){}});
 assert.equal(printCalls, 2);
 assert.deepEqual(rendered, [2,3,5]);
 assert.equal(order.printedFiles?.length ?? 0, 0);
 app.closeModal();
 assert.equal(document.querySelector("iframe.print-frame"), null);
 release(new Uint8Array());
 await loading;
});
test('shop staff configure service availability and starting prices for customers',async t=>{
 const app=await setup(t);
 await app.backend.login(true);
 app.go('settings');
 const enable=document.getElementById('shop-catalog-enabled');
 enable.checked=true;
 app.onInput({target:enable});
 const pvc=document.getElementById('catalog-offer-pvc-id');
 pvc.checked=false;
 app.onInput({target:pvc});
 const price=document.getElementById('catalog-price-scan');
 price.value='25';
 app.onInput({target:price});
 await app.onSubmit({target:document.getElementById('shop-form'),preventDefault(){}});
 assert.equal(app.s.settings.serviceCatalog.scan,25);
 assert.equal(Object.hasOwn(app.s.settings.serviceCatalog,'pvc-id'),false);
 await app.backend.login(false);
 app.go('service-new');
 for(let count=0;count<30&&!document.getElementById('service-choice');count++){
  await new Promise(resolve=>setTimeout(resolve,5));
 }
 const choice=document.getElementById('service-choice');
 assert.equal([...choice.options].some(option=>option.value==='pvc-id'||option.value==='school-supplies'),false);
 choice.value='scan';
 app.onInput({target:choice});
 assert.match(document.getElementById('service-request-form').textContent,/Starting price ₱25.00/);
});

test('interrupted print submissions show completed and retryable files and reuse the request ID',async t=>{
 const app=await setup(t);
 await app.backend.login(false);
 const file=name=>({
  pdf:{name,sha256:'0'.repeat(64),pages:1,bytes:6},
  file:new Blob(['%PDF-1'],{type:'application/pdf'}),
  options:{...defaults()},rawCopies:'1'
 });
 const id=app.s.draft.id;
 Object.assign(app.s.draft,file('First.pdf'),{attachments:[file('Second.pdf')]});
 const submit=app.backend.submit.bind(app.backend);
 const attempts=[];
 app.backend.submit=async(draft,progress)=>{
  attempts.push(draft.id);
  if(attempts.length===1){
   progress(.5,{phase:'uploaded',index:0,fraction:1});
   progress(.6,{phase:'uploading',index:1,fraction:.2});
   throw new Error('Connection interrupted');
  }
  return submit(draft,progress);
 };
 app.go('request');
 const confirm=()=>app.onClick({target:document.querySelector('[data-action="confirm"]'),preventDefault(){}});
 app.review();
 await confirm();
 const transfer=document.querySelector('#request-transfer');
 assert.match(transfer.textContent,/Submission pending confirmation/);
 assert.match(transfer.querySelector('li:first-child').textContent,/Uploaded/);
 assert.match(transfer.querySelector('li:last-child').textContent,/Retry needed/);
 app.review();
 await confirm();
 assert.deepEqual(attempts,[id,id]);
 assert.equal(app.s.submitted.id,id);
});

test('paper stock is editable and blocks an unavailable size in an existing student draft',async t=>{
 const app=await setup(t);await app.backend.login(true);app.go('settings');
 const folio=document.querySelector('[data-stock="Folio"]');
 folio.value='out';app.onInput({target:folio});
 await app.onSubmit({target:document.getElementById('shop-form'),preventDefault(){}});
 assert.deepEqual(app.s.settings.paperStock.out,['Folio']);
 await app.backend.login(false);
 app.s.draft.pdf={name:'Lecture.pdf',pages:1,bytes:200};
 app.s.draft.options={...defaults(),paper:'Folio'};
 app.go('request');
 assert.match(document.body.textContent,/Out of stock. Choose another paper size/);
 assert.equal(document.querySelector('#paper-size option[value="A4"]').textContent,'A4');
 assert.match(document.querySelector('#paper-size optgroup:nth-child(2)').label,/Quote required/);
 assert.equal(document.querySelector('[data-action="review"]').disabled,true);
 const paper=document.querySelector('#paper-size');paper.value='Legal';app.onInput({target:paper});
 const scale=document.querySelector('#scale');scale.value='actual';app.onInput({target:scale});
 assert.equal(document.querySelector('#summary-scale').textContent,'Actual size');
 assert.equal(document.querySelector('[data-action="review"]').disabled,false);
});

test('staff checklist saves each printed file and unlocks pickup when complete',async t=>{
 const app=await setup(t);await app.backend.login(true);app.go('detail','sample-1042');
 const ready=()=>document.querySelector('[data-status="Ready for Pickup"]');
 assert.equal(ready().disabled,true);
 await app.onClick({target:document.querySelector('[data-action="mark-printed"]'),preventDefault(){}});
 assert.match(document.querySelector('.print-checklist').textContent,/1 of 1 printed/);
 assert.equal(ready().disabled,false);
 await app.onClick({target:document.querySelector('[data-action="mark-printed"]'),preventDefault(){}});
 assert.equal(ready().disabled,true);
});

test('a customer requests a PVC ID and exchanges messages and a quote with the shop', async t => {
 const app = await setup(t);
 const pause = async check => {
  for (let count = 0; count < 40; count++) {
   if (check()) return;
   await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.ok(check(), 'The view did not finish loading');
 };
 const input = (id, value) => {
  const target = document.getElementById(id);
  target.value = value;
  app.onInput({ target });
 };
 const submit = id => app.onSubmit({ target: document.getElementById(id), preventDefault() {} });
 await app.backend.login(false);
 app.go('service-new');
 await pause(() => document.getElementById('service-request-form'));
 const picker = () => document.getElementById('service-file');
 const selected = () => document.getElementById('service-file-summary').textContent;
 const pickerLabel = () => document.getElementById('service-file-picker').textContent;
 const pick = (...files) => {
  const element = picker();
  Object.defineProperty(element, 'files', { configurable: true, value: files });
  app.onInput({ type: 'change', target: element });
 };
 const design = await selectedFile(2);
 design.name = 'ID.pdf';
 const previews = [];
 app.previewPdf = async (name, load, options, print, download = true) => {
  const { openPdf } = await import('../src/pdf.mjs');
  const pdf = await openPdf(await load());
  previews.push({ name, pages: pdf.numPages, download });
  await pdf.destroy();
 };
 const click = action => app.onClick({ target: document.querySelector(`[data-action="${action}"]`), preventDefault() {} });
 const senders = () => [...document.querySelectorAll('.service-messages li strong')].map(label => label.textContent);
 assert.equal(pickerLabel(), 'Choose design file');
 assert.equal(picker().hidden, true);
 let opened = false;
 picker().click = () => { opened = true; };
 await app.onClick({ target: document.getElementById('service-file-picker'), preventDefault() {} });
 assert.equal(opened, true);
 pick(design);
 assert.equal(selected(), 'Selected file · ID.pdf');
 assert.equal(pickerLabel(), 'Replace design file');
 app.render();
 pick();
 assert.equal(selected(), 'Selected file · ID.pdf');
 assert.equal(app.services.file, design);
 await app.onClick({ target: document.querySelector('[data-action="service-remove-file"]'), preventDefault() {} });
 assert.equal(pickerLabel(), 'Choose design file');
 assert.equal(app.services.file, null);
 assert.doesNotMatch(selected(), /ID[.]pdf/);
 assert.equal(document.querySelector('[data-action="service-preview-draft"]'), null);
 pick(design);
 await click('service-preview-draft');
 assert.deepEqual(previews, [{ name: 'ID.pdf', pages: 2, download: false }]);
 input('service-quantity', '2');
 input('service-sides', 'Double-sided');
 input('service-details', 'Please use full color.');
 const back = await selectedFile(1);
 back.name = 'Back.pdf';
 const rearPicker = document.getElementById('service-file-back');
 Object.defineProperty(rearPicker, 'files', { value: [back] });
 app.onInput({ type: 'change', target: rearPicker });
 await app.services.saveDraft();
 app.go('home');
 app.go('service-new');
 await pause(() => document.getElementById('service-file-back'));
 assert.match(document.getElementById('service-file-summary-back').textContent, /Back.pdf/);
 assert.equal(document.getElementById('service-details').value, 'Please use full color.');
 await submit('service-request-form');
 const service = app.s.selected;
 await pause(() => document.getElementById('service-message'));
 assert.match(document.body.textContent, /Double-sided/);
 input('service-message', 'Can I pick up on Friday?');
 await submit('service-message-form');
 app.go('home');
 await app.backend.login(true);
 await pause(() => app.services.unread.some(item => item.id === service));
 assert.match(document.querySelector('.service-inbox').textContent, /Needs reply/);
 app.go('service-detail', service);
 await pause(() => document.getElementById('service-quote'));
 await pause(() => !app.services.unread.some(item => item.id === service));
 assert.match(document.body.textContent, /Can I pick up on Friday/);
 assert.deepEqual(senders(), ['Alex Reyes']);
 assert.match(document.querySelector('[data-action="service-download"]').textContent, /Download PDF/);
 await click('service-preview');
 assert.deepEqual(previews.at(-1), { name: 'ID.pdf', pages: 2, download: true });
 await app.onClick({ target: document.querySelector('[data-action="service-preview"][data-side="back"]'), preventDefault() {} });
 assert.deepEqual(previews.at(-1), { name: 'Back.pdf', pages: 1, download: true });
 input('service-message', 'Yes, after 2 PM.');
 await submit('service-message-form');
 input('service-quote', '120');
 input('service-extras', '30');
 input('service-pickup-at', new Date(Date.now() + 32 * 3600000).toISOString().slice(0, 16));
 input('service-pickup', 'Friday after 2 PM');
 await submit('service-quote-form');
 assert.match(document.getElementById('toast').textContent,/Quote sent/);
 assert.match(document.querySelector('#service-quote-form [role="status"]').textContent,/Waiting for customer approval/);
 await app.backend.login(false);
 app.go('service-detail', service);
 await pause(() => document.querySelector('[data-next="Approved"]'));
 assert.match(document.body.textContent, /₱150.00/);
 assert.match(document.body.textContent, /Yes, after 2 PM/);
 assert.deepEqual(senders(), ['Alex Reyes', 'Nano Print Alangilan']);
 await app.onClick({ target: document.querySelector('[data-next="Approved"]'), preventDefault() {} });
 assert.match(document.body.textContent, /Approved/);
 await app.backend.login(true);
 app.go('service-detail', service);
 await pause(() => document.getElementById('service-quote'));
 input('service-quote', '130');
 await submit('service-quote-form');
 await app.backend.login(false);
 app.go('service-detail', service);
 await pause(() => document.querySelector('[data-next="Approved"]'));
 assert.match(document.body.textContent, /₱160.00/);
 await app.onClick({ target: document.querySelector('[data-next="Cancelled"]'), preventDefault() {} });
 await click('confirm');
 assert.match(document.body.textContent, /Cancelled/);
 assert.equal(document.querySelector('[data-next="Approved"]'), null);
 app.go('order-messages', 'sample-1043');
 await pause(() => document.getElementById('service-message'));
 input('service-message', 'One more copy, please.');
 await submit('service-message-form');
 assert.match(document.body.textContent, /One more copy/);
 assert.deepEqual(senders(), ['Alex Reyes']);
 assert.doesNotMatch(document.body.textContent, /Yes, after 2 PM/);
});

test('a customer can request a custom add-on and staff can read it before quoting', async t => {
 const app = await setup(t);
 await app.backend.login(false);
 app.go('request');
 await app.pick(await selectedFile(2));
 const id = app.s.draft.id;
 const input = document.getElementById('addon-other');
 input.value = '  Staple each set <separately>  ';
 app.onInput({target:input});
 assert.equal(document.getElementById('mobile-total').textContent,'Shop quote');
 app.review();
 assert.match(document.getElementById('modal-root').textContent,/Staple each set <separately>/);
 await app.onClick({target:document.querySelector('[data-action=confirm]'),preventDefault(){}});
 assert.equal(app.s.orders.find(order => order.id === id).review.otherAddon,'Staple each set <separately>');
 await app.backend.login(true);
 app.go('detail',id);
 assert.match(document.querySelector('.review-panel').textContent,/Staple each set <separately>/);
});

test('online staff see customer messages in the workspace and get a live alert', async t => {
 const app = await setup(t);
 await app.backend.login(true);
 await app.services.activityReady;
 const order = app.s.orders[0];
 app.services.receiveActivity([]);
 app.services.receiveActivity([{kind:'orders',id:order.id,customerAt:Date.now()}]);
 app.render();
 assert.match(document.getElementById('toast').textContent,/New customer message/);
 const shortcut = document.querySelector('.message-shortcut');
 assert.match(shortcut.getAttribute('aria-label'),/1 unread/);
 app.go('messages');
 assert.match(document.querySelector('h1').textContent,/Messages/);
 assert.ok(document.querySelector(`[href="#order-messages/${order.id}"]`));
});

test('PrintEase admins cannot open messages even when assigned to the shop', async t => {
 const app = await setup(t);
 await app.backend.login(true);
 app.s.session.manageShops = true;
 app.s.session.assignedShop = app.s.shopId || 'nano';
 const order = app.s.orders[0];
 app.render();
 app.go('detail',order.id);
 assert.equal(Boolean(document.querySelector('.message-shortcut')),false);
 assert.equal(document.querySelector('a[href^="#order-messages/"]'),null);
 app.go('messages');
 assert.equal(app.s.route,'home');
 app.go('order-messages',order.id);
 assert.equal(app.s.route,'home');
 history.replaceState(null,'',`#order-messages/${order.id}`);
 app.routeFromHash();
 app.render();
 assert.equal(app.s.route,'home');
 assert.equal(document.querySelector('.service-inbox'),null);
 assert.deepEqual(app.services.unread,[]);
 await assert.rejects(app.services.send(),/Only the customer and assigned shop staff/);

 const id = 'service-existing';
 await db.put('settings', {
  id, ownerId:'demo-student', customerName:'Alex Reyes', service:'pvc-id',
  quantity:1, status:'Submitted', version:0, updatedAt:Date.now()
 });
 await db.put('settings', {
  id:'restricted-message', thread:'serviceRequests/' + id,
  text:'Private message', senderId:'demo-student', senderRole:'Customer', createdAt:Date.now()
 });
 app.go('service-detail',id);
 for (let i=0; i<20 && app.services.loading; i++) await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(app.s.route,'home');
 assert.equal(document.getElementById('service-quote-form'),null);
 assert.equal(document.getElementById('service-message-form'),null);
 assert.deepEqual(app.services.messages,[]);
 assert.doesNotMatch(document.body.textContent,/Private message/);
});

test('the next print job uses acceptance day and queue number', async t => {
 const app = await setup(t);
 await app.backend.login(true);
 const order = {...app.s.orders[0], status:"Accepted"};
 app.s.orders = [
  { ...order,id:"today-first",fileName:"Today first.pdf",queue:1,queueDay:"2026-12-01" },
  { ...order,id:"yesterday-ten",fileName:"Yesterday ten.pdf",queue:10,queueDay:"2026-11-30" },
  { ...order,id:"yesterday-three",fileName:"Yesterday three.pdf",queue:3,queueDay:"2026-11-30" },
  { ...order,id:"printing-job",fileName:"Running.pdf",status:"Printing" },
  { ...order,id:"unapproved",fileName:"Waiting for quote.pdf",status:"Pending" }
 ];
 app.go("orders");
 const sequence = document.querySelector(".queue-sequence");
 assert.match(sequence.firstElementChild.textContent,/Printing now.*Running\.pdf/s);
 assert.match(sequence.lastElementChild.textContent,/Next to print.*Queue #003.*Yesterday three\.pdf.*2 more waiting/s);
 assert.doesNotMatch(sequence.textContent,/Waiting for quote/);
 assert.equal(sequence.lastElementChild.querySelector("a").getAttribute("href"),"#detail/yesterday-three");
});

test('shop staff add a service with a price and customers request it by name',async t=>{
 const app=await setup(t);
 await app.backend.login(true);
 app.go('settings');
 await app.onClick({target:document.querySelector('[data-action="add-custom-service"]'),preventDefault(){}});
 const name=document.getElementById('custom-1-name');
 assert.equal(document.activeElement === name,true);
 name.value='Poster mounting';
 app.onInput({target:name});
 const price=document.getElementById('custom-1-price');
 price.value='35';
 app.onInput({target:price});
 await app.onSubmit({target:document.getElementById('shop-form'),preventDefault(){}});
 assert.deepEqual(app.s.settings.customServices,{'custom-1':{name:'Poster mounting',price:35}});
 await app.backend.login(false);
 app.go('service-new');
 for(let i=0;i<30&&!document.getElementById('service-choice');i++)await new Promise(resolve=>setTimeout(resolve,5));
 const choice=document.getElementById('service-choice');
 choice.value='custom-1';
 app.onInput({target:choice});
 assert.match(document.getElementById('service-request-form').textContent,/Starting price ₱35\.00/);
 await app.onSubmit({target:document.getElementById('service-request-form'),preventDefault(){}});
 assert.equal(app.s.route,'service-detail');
 const id=app.s.selected;
 assert.equal((await db.get('settings',id)).serviceLabel,'Poster mounting');
});
