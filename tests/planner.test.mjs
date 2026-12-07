import test from 'node:test';
import assert from 'node:assert/strict';
import {seasonForDate,buildSearchQuery,safeProductLink,summarizeBudget,suggestLook} from '../lib/planner.mjs';

test('outing date selects a Korean season and rejects impossible dates',()=>{
  assert.equal(seasonForDate('2026-07-20'),'여름');
  assert.equal(seasonForDate('2026-12-02'),'겨울');
  assert.equal(seasonForDate('2026-02-30'),null);
  assert.equal(seasonForDate('invalid'),null);
  assert.match(buildSearchQuery({date:'2027-04-03',occasion:'wedding',gender:'men',style:'단정한'}),/봄 남자 결혼식 하객 단정한 코디/);
});
test('product links allow public HTTPS pages without accepting active schemes or credentials',()=>{
  assert.equal(safeProductLink('javascript:alert(1)'),null);
  assert.equal(safeProductLink('https://user:password@shop.example/product'),null);
  assert.equal(safeProductLink('https://127.0.0.1/a'),null);
  assert.equal(safeProductLink('https://www.musinsa.com/products/123'),'https://www.musinsa.com/products/123');
});
test('unknown product prices are counted separately from known zero-priced items',()=>{
  assert.deepEqual(summarizeBudget([{price:20000},{price:null},{price:0}],15000),{knownTotal:20000,unknownCount:1,overBudget:true});
});
const items=[{id:'a',title:'니트',category:'tops',price:30000,shop:'A'},{id:'b',title:'셔츠',category:'tops',price:60000,shop:'B'},{id:'c',title:'슬랙스',category:'bottoms',price:30000,shop:'C'},{id:'d',title:'원피스',category:'one-pieces',price:null,shop:'D'}];
test('multi-shop outfit selection keeps budget ahead of matching video keywords',()=>{
  assert.deepEqual(suggestLook(items,['셔츠'],60000),['a','c']);
  assert.deepEqual(suggestLook(items,['셔츠'],90000),['b','c']);
});
test('a complete outfit over budget is not silently returned as within budget',()=>{
  assert.deepEqual(suggestLook(items.filter(p=>p.id!=='d'),['니트'],10000),[]);
});
test('unpriced items are not preferred over a complete priced outfit',()=>{
  assert.deepEqual(suggestLook(items,['원피스'],null),['a','c']);
  assert.deepEqual(suggestLook([items[3]],[],null),['d']);
});
