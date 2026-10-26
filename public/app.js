import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.4.0/firebase-app.js';
import {getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, setPersistence, browserSessionPersistence, connectAuthEmulator} from 'https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js';
import {getFirestore, doc, collection, query, where, onSnapshot, runTransaction, serverTimestamp, Timestamp, connectFirestoreEmulator} from 'https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js';
import {firebaseConfig, useEmulators} from './firebase-config.js';
import {DEFAULT_DATA} from './defaults.js';
import {roles, canManage, londonDay, number, text, normaliseLegacy} from './model.js';

const $ = s => document.querySelector(s);
const clone = x => JSON.parse(JSON.stringify(x));
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gbp = n => '£' + Number(n).toFixed(2);
const fmtQty = q => Number(q).toLocaleString('en-GB', {maximumFractionDigits:2});
const dayStart = londonDay;
let data = {shopName:'Kebab House',menu:[],ingredients:[],sales:[]};
let tab = 'sales', menuEdit = false, stockEdit = false, renaming = false;
let saveLabelText = 'Connecting…', saveLabelErr = false, toastTimer;
let auth, db, user = null, role = null, team = [], ready = false, initialised = false, busy = false;
let streams = [], profileUnsubscribe = null, generation = 0;
let loaded = new Set();
let currentProfile = null;
const path = (c,id) => doc(db,c,id);
const manages = () => canManage(role);
const input = id => document.getElementById(id).value;

function showToast(msg) {
  $('#toast').textContent = msg;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 4000);
}
function setSaveLabel(value,error=false) {
  saveLabelText=value;saveLabelErr=error;
  const el=$('#saveLabel');
  if(el){el.textContent=value;el.className='save-label'+(error?' err':'');}
}
function message(value,error=false) {
  $('#authMessage').textContent=value;
  $('#authMessage').className=error?'error':'';
}
function stopData() {
  generation++;
  streams.forEach(stop=>stop());streams=[];loaded=new Set();
  ready=false;role=null;team=[];currentProfile=null;initialised=false;
  data={shopName:'Kebab House',menu:[],ingredients:[],sales:[]};
  tab='sales';menuEdit=false;stockEdit=false;renaming=false;
  $('#app').hidden=true;$('#authScreen').hidden=false;
  $('#view').replaceChildren();$('#headerRow').replaceChildren();$('#navRow').replaceChildren();$('#sessionLabel').textContent='';
}
function accessError(error) {
  console.error(error);
  stopData();
  message('Shop access could not be loaded. Check your connection and ask the administrator to check your role and Firestore rules. Sign out and try again.',true);
}
function errorMessage(e) {
  if(e.code === 'permission-denied') return 'Permission denied. Your role may have changed; sign out and sign in again.';
  if(e.code === 'unavailable') return 'Could not save. Check your connection and try again.';
  if(e.code === 'auth/too-many-requests') return 'Too many attempts. Wait a few minutes and try again.';
  if(e.code?.startsWith('auth/')) return 'Sign-in failed. Check your email, password and connection.';
  return e.message || 'Could not save. Please try again.';
}
async function perform(action) {
  if(busy || !ready) return;
  if(!navigator.onLine) {showToast('You are offline. Reconnect before making changes.');return;}
  busy=true;$('#busyBanner').hidden=false;setSaveLabel('Saving…');
  try {await action();setSaveLabel('Saved to Firebase ✓');}
  catch(e) {console.error(e);setSaveLabel('Not saved — try again',true);showToast(errorMessage(e));}
  finally {busy=false;$('#busyBanner').hidden=true; if(ready && !menuEdit && !stockEdit && !renaming && tab!=='team') render();}
}
function listen(target,key,apply,epoch) {
  streams.push(onSnapshot(target,{includeMetadataChanges:true},snapshot=>{
    if(epoch!==generation) return;
    apply(snapshot);
    if(!snapshot.metadata.fromCache) loaded.add(key);
    if(['settings','menu','ingredients','sales'].every(k=>loaded.has(k))) {
      ready=true;$('#authScreen').hidden=true;$('#app').hidden=false;
      if(!busy) setSaveLabel(navigator.onLine?'Connected to Firebase':'Offline — read only',!navigator.onLine);
      if(!menuEdit && !stockEdit && !renaming && tab!=='team') render();
      else if(key==='team' && tab==='team' && !$('#view').contains(document.activeElement)) render();
    }
  },e=>{if(epoch===generation)accessError(e);}));
}
function subscribeData(profile) {
  stopData();role=profile.role;currentProfile=profile;
  const epoch=generation;
  $('#app').dataset.role=role;
  $('#sessionLabel').textContent=`${profile.name} · ${role} · ${user.email}`;
  message('Loading your shop…');
  listen(path('settings','shop'),'settings',s=>{initialised=s.exists();data.shopName=s.exists()?s.data().name:'Kebab House';},epoch);
  listen(collection(db,'menu'),'menu',s=>{data.menu=s.docs.map(x=>({...x.data(),id:x.id,price:x.data().pricePence/100})).sort((a,b)=>a.sort-b.sort);},epoch);
  listen(collection(db,'ingredients'),'ingredients',s=>{data.ingredients=s.docs.map(x=>({...x.data(),id:x.id})).sort((a,b)=>a.sort-b.sort);},epoch);
  const cutoff=Timestamp.fromMillis(Date.now()-90*24*3600*1000);
  listen(query(collection(db,'sales'),where('soldAt','>=',cutoff)),'sales',s=>{
    data.sales=s.docs.map(x=>({...x.data(),id:x.id,price:x.data().pricePence/100,ts:x.data().soldAt?.toMillis()||Date.now()})).filter(x=>x.status==='completed').sort((a,b)=>a.ts-b.ts || a.id.localeCompare(b.id));
  },epoch);
  if(role==='admin') listen(collection(db,'users'),'team',s=>{team=s.docs.map(x=>({...x.data(),id:x.id}));},epoch);
}
function undoCandidate() {
  return [...data.sales].reverse().find(s=>dayStart(s.ts)===dayStart(Date.now()) && (manages() || (s.createdBy===user?.uid && s.source==='till' && Date.now()-s.ts<10*60*1000)));
}
async function addSale(id) {
  if(!initialised) throw new Error('An administrator must initialise the shop first.');
  const saleRef=doc(collection(db,'sales'));
  await runTransaction(db,async tx=>{
    const menu=await tx.get(path('menu',id));
    if(!menu.exists())throw new Error('This menu item was removed.');
    const m=menu.data();
    tx.set(saleRef,{menuId:id,name:m.name,pricePence:m.pricePence,soldAt:serverTimestamp(),createdAt:serverTimestamp(),createdBy:user.uid,status:'completed',source:'till'});
  });
  showToast('Sale recorded ✓');
}
async function undoLast() {
  const sale=undoCandidate();if(!sale)return;
  if(!confirm(`Void the sale of ${sale.name} (${gbp(sale.price)})? A record will be kept.`))return;
  await runTransaction(db,async tx=>{
    const ref=path('sales',sale.id), snap=await tx.get(ref);
    if(!snap.exists()||snap.data().status!=='completed')throw new Error('This sale has already been voided.');
    tx.update(ref,{status:'voided',voidedBy:user.uid,voidedAt:serverTimestamp()});
  });
  showToast('Sale voided; audit record retained');
}
async function adjustQty(id,delta) {
  if(!manages())throw new Error('A manager or administrator can change stock.');
  await runTransaction(db,async tx=>{
    const ref=path('ingredients',id),snap=await tx.get(ref);
    if(!snap.exists())throw new Error('Ingredient no longer exists.');
    tx.update(ref,{qty:Math.max(0,Math.round((snap.data().qty+delta)*100)/100)});
  });
}
async function writeItem(kind,id,value) {
  if(!manages())throw new Error('A manager or administrator is required.');
  const ref=id?path(kind,id):doc(collection(db,kind));
  await runTransaction(db,async tx=>{
    const old=await tx.get(ref);
    if(id&&!old.exists())throw new Error('This item has been removed.');
    tx.set(ref,{...value,sort:old.exists()?old.data().sort:Date.now()});
  });
  showToast('Saved ✓');
}
async function saveMenuItem(id) {
  const prefix='mi-'+(id||'new');
  // Existing editor IDs use mi-name-ID; new fields use mi-new-name.
  const field=k=>input(id?`mi-${k}-${id}`:`${prefix}-${k}`);
  await writeItem('menu',id,{name:text(field('name'),'Name'),pricePence:Math.round(number(field('price'),'Price',10000)*100),emoji:field('emoji').trim().slice(0,16)||'🍽️'});
  menuEdit=false;render();
}
async function saveIngredient(id) {
  const field=k=>input(id?`ing-${k}-${id}`:`ing-new-${k}`);
  await writeItem('ingredients',id,{name:text(field('name'),'Name'),qty:number(field('qty'),'Quantity'),unit:text(field('unit')||'pcs','Unit',20),lowAt:number(field('low')||'0','Low-stock threshold')});
  stockEdit=false;render();
}
async function deleteItem(kind,id) {
  if(!manages())throw new Error('A manager or administrator is required.');
  if(!confirm('Remove this item? Past sales will remain in the history.'))return;
  await runTransaction(db,async tx=>{const ref=path(kind,id);await tx.get(ref);tx.delete(ref);});
  menuEdit=false;stockEdit=false;render();
}
async function commitRename() {
  if(!manages())throw new Error('A manager or administrator is required.');
  const name=text(input('rename-in'),'Shop name',40);
  await runTransaction(db,async tx=>{const ref=path('settings','shop');const s=await tx.get(ref);if(!s.exists())throw new Error('Initialise the shop first.');tx.update(ref,{name});});
  renaming=false;render();
}
async function initialise(raw) {
  if(role!=='admin')throw new Error('Only an administrator can initialise the shop.');
  const clean=normaliseLegacy(raw);
  if(!confirm(`Set up ${clean.shopName} with ${clean.menu.length} menu items, ${clean.ingredients.length} ingredients and ${clean.sales.length} old sales?`))return;
  await runTransaction(db,async tx=>{
    const ref=path('settings','shop'),existing=await tx.get(ref);
    if(existing.exists())throw new Error('This shop is already initialised. Import is only allowed for an empty shop.');
    tx.set(ref,{name:clean.shopName});
    clean.menu.forEach((m,i)=>tx.set(path('menu','seed-'+i),m));
    clean.ingredients.forEach((m,i)=>tx.set(path('ingredients','seed-'+i),m));
    clean.sales.forEach((s,i)=>tx.set(path('sales','import-'+i),{menuId:'legacy',name:s.name,pricePence:s.pricePence,soldAt:Timestamp.fromMillis(s.ts),createdAt:serverTimestamp(),createdBy:user.uid,status:'completed',source:'import'}));
  });
  showToast('Shop initialised ✓');render();
}
async function saveMember(id) {
  if(role!=='admin')throw new Error('Only an administrator can manage access.');
  const uid=id||text(input('member-uid'),'User UID',128);
  if(uid===user.uid)throw new Error('You cannot change your own access.');
  const suffix=id||'new';
  const value={name:text(input('member-name-'+suffix),'Display name',80),role:input('member-role-'+suffix),active:input('member-active-'+suffix)==='true'};
  if(!roles.includes(value.role))throw new Error('Invalid role.');
  await runTransaction(db,async tx=>{const ref=path('users',uid);await tx.get(ref);tx.set(ref,value);});
  showToast('Team access saved ✓');render();
}
function renderTeam() {
  function form(m) {
    const id=m?.id||'new';
    return `<div class="card team-card"><h3>${m?esc(m.name):'Grant access to an account'}</h3>${m?`<p class="uid">UID: ${esc(id)}</p>`:'<label for="member-uid">Firebase Authentication UID</label><input class="in" id="member-uid" placeholder="Paste the exact UID from Firebase">'}
    <label for="member-name-${esc(id)}">Display name</label><input class="in" id="member-name-${esc(id)}" value="${esc(m?.name||'')}">
    <label for="member-role-${esc(id)}">Role</label><select class="in" id="member-role-${esc(id)}">${roles.map(r=>`<option ${r===(m?.role||'staff')?'selected':''}>${r}</option>`).join('')}</select>
    <label for="member-active-${esc(id)}">Access</label><select class="in" id="member-active-${esc(id)}"><option value="true">Enabled</option><option value="false" ${m?.active===false?'selected':''}>Disabled</option></select>
    <button class="btn btn-ink" data-action="save-member" ${m?`data-id="${esc(id)}"`:''}>Save access</button></div>`;
  }
  return '<div class="eyebrow"><h2 class="display">Your team</h2></div><div class="notice">Create the email/password account in Firebase Console → Authentication → Users first. Copy its UID here to assign a role. Disabling access blocks shop data; passwords are managed by Firebase Authentication.</div>'+
    team.map(m=>m.id===user.uid?`<div class="card team-card"><b>${esc(m.name)} · admin (you)</b><p class="uid">${esc(m.id)}</p><p class="help-text">Your own access cannot be changed here.</p></div>`:form(m)).join('')+form(null);
}
function render() {
  if(!ready||!role)return;
  renderHeader();renderNav();
  if(!initialised) {
    $('#view').innerHTML='<div class="notice"><h2 class="display">Set up your shop</h2><p>Your Firebase connection is ready. '+(role==='admin'?'Load the starter menu or import a backup from the original app. Import must happen before loading starter data.':'An administrator needs to initialise the menu and stock.')+'</p>'+(role==='admin'?'<button class="btn btn-red" data-action="seed">Load starter menu & stock</button><p style="margin-top:16px"><label for="legacyFile">Or import your old JSON backup</label><input id="legacyFile" type="file" accept="application/json,.json"></p><button class="btn btn-ink" data-action="import">Import backup</button>':'')+'</div>';
    if(tab==='team'&&role==='admin')$('#view').innerHTML+=renderTeam();
    return;
  }
  $('#view').innerHTML=tab==='sales'?renderSales():tab==='stock'?renderStock():tab==='team'&&role==='admin'?renderTeam():renderHistory();
}

document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]');if(!el)return;
  const a=el.dataset.action,id=el.dataset.id;
  if(a==='logout'){if(!busy)signOut(auth).catch(e=>showToast(errorMessage(e)));return;}
  if(!ready||busy)return;
  if(a==='tab'){tab=id;menuEdit=false;stockEdit=false;renaming=false;render();return;}
  if(a==='toggle-menu-edit'&&manages()){menuEdit=!menuEdit;render();return;}
  if(a==='toggle-stock-edit'&&manages()){stockEdit=!stockEdit;render();return;}
  if(a==='rename'&&manages()){renaming=true;render();return;}
  if(a==='rename-cancel'){renaming=false;render();return;}
  const actions={sale:()=>addSale(id),undo:undoLast,adjust:()=>adjustQty(id,Number(el.dataset.delta)),'save-menu-item':()=>saveMenuItem(id),'add-menu-item':()=>saveMenuItem(null),'del-menu-item':()=>deleteItem('menu',id),'save-ing':()=>saveIngredient(id),'add-ing':()=>saveIngredient(null),'del-ing':()=>deleteItem('ingredients',id),'rename-save':commitRename,seed:()=>initialise(clone(DEFAULT_DATA)),'save-member':()=>saveMember(id),import:async()=>{
    const file=$('#legacyFile').files[0];if(!file)throw new Error('Choose your JSON backup first.');
    if(file.size>2000000)throw new Error('Backup is too large for this importer.');
    await initialise(JSON.parse(await file.text()));
  }};
  if(actions[a])perform(actions[a]);
});
document.addEventListener('keydown',e=>{
  if(!renaming||busy)return;
  if(e.key==='Enter')perform(commitRename);
  if(e.key==='Escape'){renaming=false;render();}
});
for(const event of ['online','offline'])window.addEventListener(event,()=>{if(ready)setSaveLabel(navigator.onLine?'Reconnecting…':'Offline — read only',!navigator.onLine);});

async function start() {
  if(Object.values(firebaseConfig).some(v=>typeof v!=='string'||v.includes('PASTE_'))) {
    message('Setup required: fill in public/firebase-config.js with your Firebase web app configuration, then follow START-HERE.md.');return;
  }
  if(location.protocol==='file:'){message('Open this app through Firebase Hosting or a local web server. See START-HERE.md.',true);return;}
  const app=initializeApp(firebaseConfig);auth=getAuth(app);db=getFirestore(app);
  if(useEmulators){
    if(!['localhost','127.0.0.1'].includes(location.hostname))throw new Error('Emulators are only allowed on localhost.');
    connectAuthEmulator(auth,'http://127.0.0.1:9099');connectFirestoreEmulator(db,'127.0.0.1',8080);
  }
  await setPersistence(auth,browserSessionPersistence);
  $('#loginForm').addEventListener('submit',async e=>{
    e.preventDefault();const submit=$('#loginForm button[type="submit"]');submit.disabled=true;message('Signing in…');
    try{await signInWithEmailAndPassword(auth,input('email').trim(),input('password'));$('#password').value='';}
    catch(e){message(errorMessage(e),true);}finally{submit.disabled=false;}
  });
  $('#resetPassword').addEventListener('click',async()=>{
    const email=input('email').trim();if(!email){message('Enter your email address first.',true);return;}
    try{await sendPasswordResetEmail(auth,email);message('If this email has an account, a password reset email will arrive shortly.');}
    catch(e){message(e.code==='auth/user-not-found'?'If this email has an account, a password reset email will arrive shortly.':errorMessage(e),true);}
  });
  $('#authSignout').addEventListener('click',()=>signOut(auth).catch(e=>message(errorMessage(e),true)));
  onAuthStateChanged(auth,next=>{
    if(profileUnsubscribe)profileUnsubscribe();profileUnsubscribe=null;
    stopData();user=next;$('#loginForm').hidden=!!next;$('#authSignout').hidden=!next;
    if(!next){message('Use the account provided by your administrator.');return;}
    message('Checking your team access…');
    profileUnsubscribe=onSnapshot(path('users',next.uid),s=>{
      if(user?.uid!==next.uid)return;
      const p=s.data();
      if(!s.exists()||!p.active||!roles.includes(p.role)){
        stopData();message(`This account does not have active shop access. Give your administrator this UID: ${next.uid}`,true);return;
      }
      if(currentProfile?.role!==p.role || currentProfile?.name!==p.name)subscribeData(p);
    },accessError);
  });
}
start().catch(e=>{console.error(e);message('Firebase could not start. Check your configuration and internet connection.',true);});
function renderHeader(){
  var h;
  if (renaming) {
    h = '<div class="rename-row">' +
          '<input id="rename-in" value="' + esc(data.shopName) + '" maxlength="40">' +
          '<button class="icon-btn dark press" data-action="rename-save" aria-label="Save name">✓</button>' +
          '<button class="icon-btn press" data-action="rename-cancel" aria-label="Cancel">✕</button>' +
        '</div>';
  } else {
    h = '<button class="shop-btn" data-action="rename" aria-label="Rename shop">' +
          '<span class="shop-name display">' + esc(data.shopName) + '</span>' +
          '<span class="pencil">✏️</span>' +
        '</button>';
  }
  var today = new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  h += '<div class="head-right">' +
         '<div class="head-date">' + today + '</div>' +
         '<div class="save-label' + (saveLabelErr ? " err" : "") + '" id="saveLabel">' + esc(saveLabelText) + '</div>' +
       '</div>';
  h = '<span class="shop-title display">' + esc(data.shopName) + '</span>' + h;
  $("#headerRow").innerHTML = h;
  if (renaming) {
    requestAnimationFrame(function(){
      var el = $("#rename-in");
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    });
  }
}

function renderNav(){
  var tabs = [
    { id: "sales",   label: "Sales",   icon: "🧾" },
    { id: "stock",   label: "Stock",   icon: "📦" },
    { id: "history", label: "History", icon: "📊" }
  ];
  if(role === "admin") tabs.push({id:"team",label:"Team",icon:"👥"});
  $("#navRow").innerHTML = tabs.map(function(t){
    return '<button class="tabbtn press' + (tab === t.id ? " active" : "") + '" data-action="tab" data-id="' + t.id + '">' +
             '<span class="ticon">' + t.icon + '</span><span>' + t.label + '</span>' +
           '</button>';
  }).join("");
}

/* ---------------- render: sales ---------------- */
function menuTile(m){
  return '<button class="card tile press" data-action="sale" data-id="' + esc(m.id) + '">' +
           '<div class="emoji">' + esc(m.emoji || "🍽️") + '</div>' +
           '<div class="tname">' + esc(m.name) + '</div>' +
           '<div class="tprice display">' + gbp(m.price) + '</div>' +
         '</button>';
}

function menuEditor(m){
  return '<div class="card ed">' +
           '<div class="ed-row">' +
             '<div class="fld w-sm"><span class="lbl">Icon</span><input class="in" id="mi-emoji-' + esc(m.id) + '" value="' + esc(m.emoji || "") + '" maxlength="4"></div>' +
             '<div class="fld"><span class="lbl">Name</span><input class="in" id="mi-name-' + esc(m.id) + '" value="' + esc(m.name) + '"></div>' +
             '<div class="fld w-md"><span class="lbl">Price £</span><input class="in" id="mi-price-' + esc(m.id) + '" value="' + esc(m.price) + '" inputmode="decimal"></div>' +
           '</div>' +
           '<div class="ed-actions">' +
             '<button class="btn btn-ghost press" data-action="del-menu-item" data-id="' + esc(m.id) + '" aria-label="Remove ' + esc(m.name) + '">🗑</button>' +
             '<button class="btn btn-ink press" data-action="save-menu-item" data-id="' + esc(m.id) + '">✓ Save</button>' +
           '</div>' +
         '</div>';
}

function renderSales(){
  var todayKey = dayStart(Date.now());
  var today = data.sales.filter(function(s){ return dayStart(s.ts) === todayKey; });
  var total = 0;
  for (var i = 0; i < today.length; i++) total += today[i].price;
  var last = undoCandidate();

  var h = '<div class="today">' +
            '<div class="today-eyebrow display">Today\'s takings</div>' +
            '<div class="today-row">' +
              '<span class="today-total display" id="todayTotal">' + gbp(total) + '</span>' +
              '<span class="today-count">' + today.length + (today.length === 1 ? " order" : " orders") + '</span>' +
            '</div>' +
            (last ? '<button class="undo-btn press" data-action="undo">↩ Undo · ' + esc(last.name) + '</button>' : '') +
          '</div>';

  h += '<div class="eyebrow"><span class="display">Tap to sell</span>' +
         '<button class="edit-toggle press' + (menuEdit ? " on" : "") + '" data-action="toggle-menu-edit">' +
           (menuEdit ? "✓ Done" : "✏️ Edit") +
         '</button></div>';

  if (menuEdit) {
    h += '<div class="stock-list">' + data.menu.map(menuEditor).join("") +
           '<div class="adder">' +
             '<div class="ed-row">' +
               '<div class="fld w-sm"><span class="lbl">Icon</span><input class="in" id="mi-new-emoji" placeholder="🥙" maxlength="4"></div>' +
               '<div class="fld"><span class="lbl">New item</span><input class="in" id="mi-new-name" placeholder="Lamb shish"></div>' +
               '<div class="fld w-md"><span class="lbl">Price £</span><input class="in" id="mi-new-price" placeholder="9.50" inputmode="decimal"></div>' +
             '</div>' +
             '<div class="ed-row"><button class="btn btn-red grow press" data-action="add-menu-item">＋ Add to menu</button></div>' +
           '</div>' +
         '</div>';
  } else if (data.menu.length === 0) {
    h += '<div class="empty">'+(manages()?'The menu is empty — tap Edit to add your first item.':'The menu is empty. Ask a manager to add items.')+'</div>';
  } else {
    h += '<div class="grid">' + data.menu.map(menuTile).join("") + '</div>';
  }
  return h;
}

/* ---------------- render: stock ---------------- */
function stockRow(x){
  var low = x.qty <= x.lowAt;
  return '<div class="card srow' + (low ? " low" : "") + '">' +
           '<div class="sname">' + esc(x.name) +
             (low ? '<span class="low-tag">⚠ Running low</span>' : '') +
           '</div>' +
           '<button class="qbtn press" data-action="adjust" data-id="' + esc(x.id) + '" data-delta="-1"' + (x.qty <= 0 ? " disabled" : "") + ' aria-label="One less ' + esc(x.name) + '">−</button>' +
           '<div class="qty-box"><div class="qty-num display">' + fmtQty(x.qty) + '</div><div class="qty-unit">' + esc(x.unit) + '</div></div>' +
           '<button class="qbtn plus press" data-action="adjust" data-id="' + esc(x.id) + '" data-delta="1" aria-label="One more ' + esc(x.name) + '">＋</button>' +
         '</div>';
}

function ingredientEditor(x){
  return '<div class="card ed">' +
           '<div class="ed-row">' +
             '<div class="fld"><span class="lbl">Ingredient</span><input class="in" id="ing-name-' + esc(x.id) + '" value="' + esc(x.name) + '"></div>' +
             '<div class="fld w-sm"><span class="lbl">In stock</span><input class="in" id="ing-qty-' + esc(x.id) + '" value="' + esc(x.qty) + '" inputmode="decimal"></div>' +
           '</div>' +
           '<div class="ed-row">' +
             '<div class="fld w-sm"><span class="lbl">Unit</span><input class="in" id="ing-unit-' + esc(x.id) + '" value="' + esc(x.unit) + '"></div>' +
             '<div class="fld w-md"><span class="lbl">Warn below</span><input class="in" id="ing-low-' + esc(x.id) + '" value="' + esc(x.lowAt) + '" inputmode="decimal"></div>' +
             '<div class="fld"></div>' +
             '<button class="btn btn-ghost press" data-action="del-ing" data-id="' + esc(x.id) + '" aria-label="Remove ' + esc(x.name) + '">🗑</button>' +
             '<button class="btn btn-ink press" data-action="save-ing" data-id="' + esc(x.id) + '">✓ Save</button>' +
           '</div>' +
         '</div>';
}

function renderStock(){
  var lows = data.ingredients.filter(function(x){ return x.qty <= x.lowAt; });
  var h = "";

  if (lows.length && !stockEdit) {
    h += '<div class="card banner">' +
           '<div style="font-size:20px">⚠️</div>' +
           '<div><b>Time to reorder</b><span class="blist">' +
             lows.map(function(x){ return esc(x.name); }).join(" · ") +
           '</span></div>' +
         '</div>';
  }

  h += '<div class="eyebrow"><span class="display">In the kitchen</span>' +
         '<button class="edit-toggle press' + (stockEdit ? " on" : "") + '" data-action="toggle-stock-edit">' +
           (stockEdit ? "✓ Done" : "✏️ Edit") +
         '</button></div>';

  if (stockEdit) {
    h += '<div class="stock-list">' + data.ingredients.map(ingredientEditor).join("") +
           '<div class="adder">' +
             '<div class="ed-row">' +
               '<div class="fld"><span class="lbl">New ingredient</span><input class="in" id="ing-new-name" placeholder="Halloumi"></div>' +
               '<div class="fld w-sm"><span class="lbl">In stock</span><input class="in" id="ing-new-qty" placeholder="10" inputmode="decimal"></div>' +
             '</div>' +
             '<div class="ed-row">' +
               '<div class="fld w-sm"><span class="lbl">Unit</span><input class="in" id="ing-new-unit" placeholder="kg"></div>' +
               '<div class="fld w-md"><span class="lbl">Warn below</span><input class="in" id="ing-new-low" placeholder="3" inputmode="decimal"></div>' +
               '<button class="btn btn-red grow press" data-action="add-ing">＋ Add</button>' +
             '</div>' +
           '</div>' +
         '</div>';
  } else if (data.ingredients.length === 0) {
    h += '<div class="empty">'+(manages()?'No ingredients yet — tap Edit to add stock.':'No ingredients yet. Ask a manager to add stock.')+'</div>';
  } else {
    h += '<div class="stock-list">' + data.ingredients.map(stockRow).join("") + '</div>';
  }
  return h;
}

/* ---------------- render: history ---------------- */
function renderHistory(){
  var byDay = {};
  for (var i = 0; i < data.sales.length; i++) {
    var s = data.sales[i];
    var k = dayStart(s.ts);
    if (!byDay[k]) byDay[k] = { total: 0, count: 0, ts: k };
    byDay[k].total += s.price;
    byDay[k].count += 1;
  }

  var cols = [];
  var weekTotal = 0;
  for (var d = 6; d >= 0; d--) {
    var dt = new Date(dayStart(Date.now())); dt.setUTCDate(dt.getUTCDate() - d);
    var kk = dt.getTime();
    var t = byDay[kk] ? byDay[kk].total : 0;
    weekTotal += t;
    cols.push({ label: dt.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }), total: t, isToday: d === 0 });
  }
  var max = 1;
  for (var c = 0; c < cols.length; c++) if (cols[c].total > max) max = cols[c].total;

  var h = '<div class="card chart-card">' +
            '<div class="chart-head"><span class="display">Last 7 days</span><span class="wk display">' + gbp(weekTotal) + '</span></div>' +
            '<div class="chart">' +
              cols.map(function(cl){
                var px = cl.total > 0 ? Math.max(6, Math.round(cl.total / max * 140)) : 0;
                return '<div class="col">' +
                         (cl.total > 0 ? '<div class="val">' + gbp(cl.total) + '</div>' : '') +
                         '<div class="bar' + (cl.isToday ? " today-bar" : "") + '" style="height:' + px + 'px"></div>' +
                       '</div>';
              }).join("") +
            '</div>' +
            '<div class="days">' + cols.map(function(cl){ return '<span>' + cl.label + '</span>'; }).join("") + '</div>' +
          '</div>';

  h += '<div class="eyebrow"><span class="display">Day by day</span><span class="help-text">Last 90 days loaded</span></div>';

  var list = [];
  for (var k2 in byDay) list.push(byDay[k2]);
  list.sort(function(a, b){ return b.ts - a.ts; });
  list = list.slice(0, 14);
  var todayKey = dayStart(Date.now());

  if (list.length === 0) {
    h += '<div class="empty">No sales in the last 90 days — they\'ll show up here day by day.</div>';
  } else {
    h += '<div class="dlist">' + list.map(function(dd){
           var isToday = dd.ts === todayKey;
           var label = isToday ? "Today" :
             new Date(dd.ts).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
           return '<div class="drow' + (isToday ? " is-today" : "") + '">' +
                    '<div><div class="dl">' + label + '</div>' +
                    '<div class="dc">' + dd.count + (dd.count === 1 ? " order" : " orders") + '</div></div>' +
                    '<div class="dt display">' + gbp(dd.total) + '</div>' +
                  '</div>';
         }).join("") + '</div>';
  }

  
  return h;
}

