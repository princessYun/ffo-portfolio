import test from 'node:test';
import assert from 'node:assert/strict';
import { getDemoLooks } from '../lib/demo-looks.mjs';
import { existsSync } from 'node:fs';
const demo = {date:'2026-12-25', occasion:'date', gender:'women', style:'미니멀', budget:200000};

test('winter date demo returns three eligible outfits and adds only shown prices',()=>{
  const result=getDemoLooks(demo);
  assert.equal(result.length,3);
  assert.equal(result[0].id,'soft');
  for(const outfit of result) {
    assert.equal(outfit.total,outfit.pieces.reduce((sum,p)=>sum+p.price,0));
    assert.ok(outfit.total<=demo.budget);
    assert.match(outfit.seasonAdvice,/코트/);
    for(const piece of outfit.pieces) assert.ok(existsSync(new URL('../public'+piece.image, import.meta.url)));
  }
});

test('budget, occasion, and preferred style affect the options',()=>{
  assert.ok(getDemoLooks({...demo,budget:100000}).every(x=>x.total<=100000));
  assert.deepEqual(getDemoLooks({...demo,budget:30000}),[]);
  assert.equal(getDemoLooks({...demo,style:'로맨틱'})[0].id,'black');
  assert.ok(getDemoLooks({...demo,occasion:'wedding',gender:'men'}).every(x=>['city','smart'].includes(x.id)));
});

test('invalid date does not produce a recommendation',()=>{
  assert.deepEqual(getDemoLooks({...demo,date:'2026-02-31'}),[]);
});
