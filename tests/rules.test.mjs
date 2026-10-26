import {readFile} from 'node:fs/promises';
import {test,before,after,beforeEach} from 'node:test';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,collection,setDoc,getDoc,getDocs,updateDoc,deleteDoc,serverTimestamp,Timestamp,writeBatch,runTransaction} from 'firebase/firestore';
let env;
const db=uid=>uid?env.authenticatedContext(uid).firestore():env.unauthenticatedContext().firestore();
const item={name:'Kebab',pricePence:850,emoji:'🥙',sort:1};
const sale=(uid,overrides={})=>({menuId:'m1',name:'Kebab',pricePence:850,soldAt:serverTimestamp(),createdAt:serverTimestamp(),createdBy:uid,status:'completed',source:'till',...overrides});
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-kebab-house',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}});});
after(async()=>{await env?.cleanup();});
beforeEach(async()=>{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
    const d=ctx.firestore();
    for(const [uid,role,active] of [['owner','admin',true],['boss','manager',true],['worker','staff',true],['other','staff',true],['disabled','admin',false]])await setDoc(doc(d,'users',uid),{name:uid,role,active});
    await setDoc(doc(d,'settings','shop'),{name:'Kebab House'});
    await setDoc(doc(d,'menu','m1'),item);
    await setDoc(doc(d,'ingredients','i1'),{name:'Meat',qty:20,unit:'kg',lowAt:5,sort:1});
  });
});
test('signed-out, unassigned and disabled accounts cannot read or write shop records',async()=>{
  for(const uid of [null,'unknown','disabled']){
    await assertFails(getDoc(doc(db(uid),'menu','m1')));
    await assertFails(setDoc(doc(db(uid),'sales','s1'),sale(uid||'x')));
  }
});
test('staff read data and record sales with matching server-validated menu prices',async()=>{
  const d=db('worker');await assertSucceeds(getDocs(collection(d,'menu')));
  await assertSucceeds(setDoc(doc(d,'sales','s1'),sale('worker')));
  await assertFails(setDoc(doc(d,'sales','s2'),sale('worker',{pricePence:1})));
  await assertFails(setDoc(doc(d,'sales','s3'),sale('other')));
  await assertFails(setDoc(doc(d,'sales','s4'),sale('worker',{name:'Fake'})));
  await assertFails(setDoc(doc(d,'sales','s5'),sale('worker',{soldAt:Timestamp.fromMillis(0)})));
});
test('staff cannot edit menu, stock, settings or grant themselves a role',async()=>{
  const d=db('worker');
  await assertFails(updateDoc(doc(d,'menu','m1'),{pricePence:1}));
  await assertFails(updateDoc(doc(d,'ingredients','i1'),{qty:999}));
  await assertFails(updateDoc(doc(d,'settings','shop'),{name:'Hacked'}));
  await assertFails(updateDoc(doc(d,'users','worker'),{role:'admin'}));
  await assertFails(setDoc(doc(db('unknown'),'users','unknown'),{name:'Unknown',role:'admin',active:true}));
  await assertFails(getDocs(collection(d,'users')));
});
test('managers edit business data but cannot manage users; validation rejects invalid writes',async()=>{
  const d=db('boss');
  await assertSucceeds(updateDoc(doc(d,'menu','m1'),{pricePence:900}));
  await assertSucceeds(updateDoc(doc(d,'ingredients','i1'),{qty:19}));
  await assertFails(updateDoc(doc(d,'ingredients','i1'),{qty:-1}));
  await assertFails(updateDoc(doc(d,'menu','m1'),{pricePence:10.5}));
  await assertFails(updateDoc(doc(d,'menu','m1'),{unexpected:true}));
  await assertFails(updateDoc(doc(d,'users','worker'),{role:'manager'}));
});
test('admin manages other accounts but cannot remove their own access',async()=>{
  const d=db('owner');
  await assertSucceeds(updateDoc(doc(d,'users','worker'),{role:'manager'}));
  await assertSucceeds(setDoc(doc(d,'users','new'),{name:'New',role:'staff',active:true}));
  await assertSucceeds(getDocs(collection(d,'users')));
  await assertFails(updateDoc(doc(d,'users','owner'),{active:false}));
  await assertFails(deleteDoc(doc(d,'users','owner')));
  await assertFails(setDoc(doc(d,'users','bad'),{name:'Bad',role:'god',active:true}));
});
test('staff can void their own recent sale but cannot change totals or void others',async()=>{
  const d=db('worker');await setDoc(doc(d,'sales','s1'),sale('worker'));
  await assertFails(updateDoc(doc(db('other'),'sales','s1'),{status:'voided',voidedBy:'other',voidedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(d,'sales','s1'),{pricePence:0}));
  await assertSucceeds(updateDoc(doc(d,'sales','s1'),{status:'voided',voidedBy:'worker',voidedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(d,'sales','s1'),{status:'completed'}));
  await assertFails(deleteDoc(doc(db('owner'),'sales','s1')));
});
test('old sales require a manager to void',async()=>{
  await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'sales','old'),sale('worker',{createdAt:Timestamp.fromMillis(Date.now()-3600000),soldAt:Timestamp.fromMillis(Date.now()-3600000)})));
  const voidData=uid=>({status:'voided',voidedBy:uid,voidedAt:serverTimestamp()});
  await assertFails(updateDoc(doc(db('worker'),'sales','old'),voidData('worker')));
  await assertSucceeds(updateDoc(doc(db('boss'),'sales','old'),voidData('boss')));
});
test('revoking a role blocks subsequent reads and writes immediately',async()=>{
  const d=db('worker');await assertSucceeds(getDoc(doc(d,'menu','m1')));
  await updateDoc(doc(db('owner'),'users','worker'),{active:false});
  await assertFails(getDoc(doc(d,'menu','m1')));await assertFails(setDoc(doc(d,'sales','s1'),sale('worker')));
  await assertSucceeds(getDoc(doc(d,'users','worker')));
});
test('legacy import is admin-only and only in the first initialisation transaction',async()=>{
  const imported=uid=>sale(uid,{menuId:'legacy',source:'import',soldAt:Timestamp.fromMillis(1000)});
  await assertFails(setDoc(doc(db('owner'),'sales','legacy'),imported('owner')));
  await env.withSecurityRulesDisabled(c=>deleteDoc(doc(c.firestore(),'settings','shop')));
  const d=db('owner'),b=writeBatch(d);b.set(doc(d,'settings','shop'),{name:'Imported'});b.set(doc(d,'sales','legacy'),imported('owner'));
  await assertSucceeds(b.commit());
  await assertFails(setDoc(doc(db('worker'),'sales','legacy2'),imported('worker')));
});
test('concurrent stock adjustments do not overwrite each other',async()=>{
  async function decrement(uid){const d=db(uid),ref=doc(d,'ingredients','i1');await runTransaction(d,async tx=>{const s=await tx.get(ref);tx.update(ref,{qty:s.data().qty-1});});}
  await Promise.all([decrement('owner'),decrement('boss')]);
  const s=await getDoc(doc(db('owner'),'ingredients','i1'));
  if(s.data().qty!==18)throw new Error('Concurrent update lost');
});
