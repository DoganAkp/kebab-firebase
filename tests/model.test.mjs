import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normaliseLegacy,londonDay,canManage,number} from '../public/model.js';
import {DEFAULT_DATA} from '../public/defaults.js';
test('legacy data converts pounds to integer pence without changing the original',()=>{
  const d=normaliseLegacy(DEFAULT_DATA);assert.equal(d.menu[0].pricePence,850);assert.equal(DEFAULT_DATA.menu[0].price,8.5);assert.equal(d.ingredients.length,12);
});
test('invalid quantities and oversized migration fail before writing',()=>{
  assert.throws(()=>number('Infinity','Qty'));assert.throws(()=>number('-1','Qty'));assert.throws(()=>number('8x','Qty'));assert.throws(()=>number('','Qty'));
  assert.throws(()=>normaliseLegacy({...DEFAULT_DATA,sales:Array(401).fill({})}));
  assert.throws(()=>normaliseLegacy({...DEFAULT_DATA,sales:[{name:'Bad',price:1,ts:Date.now()+60000}]}));
});
test('business dates use London time including daylight saving',()=>{
  assert.equal(londonDay(Date.parse('2026-07-01T23:30:00Z')),Date.parse('2026-07-02T00:00:00Z'));
  assert.equal(londonDay(Date.parse('2026-12-01T23:30:00Z')),Date.parse('2026-12-01T00:00:00Z'));
});
test('only managers and admins manage inventory',()=>{
  assert.equal(canManage('staff'),false);assert.equal(canManage('admin'),true);assert.equal(canManage('manager'),true);assert.equal(canManage(null),false);
});
