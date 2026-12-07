import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeShoppingSearch, parseProduct, assembleLooks } from '../lib/product-search.mjs';

const offer=(n,price,shop="A")=>({name:n,price,shop,url:`https://example.com/products/${n}`,image:null});
test('only direct HTTPS merchant offers with priced KRW and no stock warning qualify',()=>{
  const item={title:"니트",source:"쇼핑몰",price:"₩39,000",extracted_price:39000,link:"https://example.com/products/knit"};
  assert.equal(parseProduct(item)?.price,39000);
  assert.equal(parseProduct({...item,price:"$39"}),null);
  assert.equal(parseProduct({...item,link:"https://www.google.com/search?q=knit"}),null);
  assert.equal(parseProduct({...item,availability:"품절"}),null);
});
test('complete looks keep budget and use distinct items, and prefer two stores',()=>{
  const a=[offer("knit",40),offer("jumper",50,"B")], b=[offer("pants",40),offer("denim",45,"C")];
  const groups=[{query:"top",products:a},{query:"bottom",products:b}];
  const re=assembleLooks([{query:"top"},{query:"bottom"}],groups,90);
  assert.equal(re[0].shopCount,2);
  assert.ok(re.every(x=>x.total<=90 && x.items.length===2));
  assert.equal(assembleLooks([{query:"top"},{query:"shoes"}],groups,100).length,0);
});
test('route only calls upstream on authorized requests; resolves merchant detail, sets country, hides key',async()=>{
  const url="https://ffo.example/api/products";
  const request=(origin="https://ffo.example")=>new Request(url,{method:"POST",headers:{origin},body:JSON.stringify({queries:["여성 니트"]})});
  const calls=[];
  const fetcher=async u=>{calls.push(u);return Response.json(u.searchParams.get("engine")==="google_shopping"?{shopping_results:[{title:"니트",immersive_product_page_token:"token"}]}:{product_results:{stores:[{name:"A",link:"https://example.com/products/1",price:"39,900원",extracted_price:39900}]}});};
  const config={getKey:()=>"key-not-public",fetcher,getUser:async()=>({userId:"abc"})};
  assert.equal((await makeShoppingSearch({...config,getKey:()=>undefined})(request())).status,503);
  assert.equal((await makeShoppingSearch({...config,getUser:async()=>null})(request())).status,401);
  const go=makeShoppingSearch(config);
  assert.equal((await go(request("https://other.example"))).status,403);
  assert.equal(calls.length,0);
  const response=await go(request());const data=await response.json();
  assert.equal(calls[0].searchParams.get("gl"),"kr");
  assert.equal(calls.length,2);
  assert.equal(data.groups[0].products[0].url,"https://example.com/products/1");
  assert.ok(!JSON.stringify(data).includes("key-not-public"));
  assert.equal((await go(request())).status,429);
});
