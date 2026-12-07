import { safeProductLink } from "./planner.mjs";

const tidy = (input, max) => typeof input === "string" ? input.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0,max) : "";
const merchant = (value) => {
  const link = safeProductLink(tidy(value, 1800));
  if (!link) return null;
  const url = new URL(link);
  if (/(^|\.)(google\.com|google\.co\.kr|serpapi\.com|gstatic\.com)$/.test(url.hostname)) return null;
  if (!url.pathname.replaceAll("/", "") && !url.search) return null;
  return url.href;
};
const won = (price, amount) => /원|₩|KRW/i.test(tidy(price, 64)) &&
  Number.isSafeInteger(amount) && amount > 0 && amount <= 5000000 ? amount : null;

export function normalizeTerms(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 5) return [];
  const terms = raw.map(x=>tidy(x,56));
  return terms.some(q=>!q || /https?:|www\.|[<>]/i.test(q)) ? [] : [...new Set(terms)];
}

export function parseProduct(row, fallback={}) {
  const name=tidy(row?.title||fallback.title,120);
  const shop=tidy(row?.name||row?.source||fallback.source,65);
  const url=merchant(row?.link);
  const price=won(row?.price, row?.extracted_price);
  if(!name || !shop || !url || !price || /품절|out of stock/i.test(String(row?.availability||""))) return null;
  return {name,shop,url,price,image:safeProductLink(tidy(row?.thumbnail||fallback.thumbnail,1200))};
}

export function assembleLooks(parts, groups, budget=null) {
  const choices = parts.map(({query})=>groups.find(g=>g.query===query)?.products || []);
  if (!choices.length || choices.some(x=>!x.length)) return [];
  // Keep each slot small, deduplicate offers, prefer variety only within the stated budget.
  let combinations=[[]];
  for(const group of choices) combinations=combinations.flatMap(row=>group.slice(0,3).filter(item=>!row.some(x=>x.url===item.url)).map(item=>[...row,item]));
  return combinations.map(items=>({items,total:items.reduce((sum,x)=>sum+x.price,0),shopCount:new Set(items.map(x=>x.shop)).size}))
    .filter(x=>budget===null || x.total<=budget)
    .sort((a,b)=>b.shopCount-a.shopCount || a.total-b.total)
    .slice(0,3);
}

export function makeShoppingSearch({fetcher=fetch, getKey, getUser, now=Date.now}){
  const cache=new Map(), recent=new Map(), inflight=new Map();
  let rateWindow=0, requests=0;
  function json(payload,status=200){return Response.json(payload,{status,headers:{"Cache-Control":"private, no-store"}});}
  async function provider(params,key){
    const endpoint=new URL("https://serpapi.com/search.json");
    for(const [param,val] of Object.entries({...params,api_key:key})) endpoint.searchParams.set(param,val);
    const res=await fetcher(endpoint,{signal:AbortSignal.timeout(9000),redirect:"error"});
    if(!res.ok) throw Error("provider");
    const data=await res.json();
    if(data.error) throw Error("provider");
    return data;
  }
  async function offers(query,key) {
    const t=now();const cached=cache.get(query);
    if(cached && cached.until>t) return cached.products;
    if(inflight.has(query)) return inflight.get(query);
    const promise=(async()=>{
      const data=await provider({engine:"google_shopping",q:query,gl:"kr",hl:"ko"},key);
      const rows=Array.isArray(data.shopping_results)?data.shopping_results.slice(0,12):[];
      const direct=rows.map(row=>parseProduct(row)).filter(Boolean);
      const tokens=direct.length<3 ? rows.filter(row=>typeof row?.immersive_product_page_token==="string" && row.immersive_product_page_token.length<=4096).slice(0,2) : [];
      const detailResults=await Promise.allSettled(tokens.map(async row=>{
        const extra=await provider({engine:"google_immersive_product",page_token:row.immersive_product_page_token},key);
        const stores=extra?.product_results?.stores;
        return Array.isArray(stores)?stores.slice(0,6).map(offer=>parseProduct(offer,row)).filter(Boolean):[];
      }));
      if(!direct.length && detailResults.length && detailResults.every(x=>x.status==="rejected")) throw Error("details");
      const items=[...direct,...detailResults.flatMap(x=>x.status==="fulfilled"?x.value:[])];
      const products=[...new Map(items.map(x=>[x.url,x])).values()].slice(0,6);
      if(cache.size>=160) cache.delete(cache.keys().next().value);
      cache.set(query,{products,until:t+30*60*1000});
      return products;
    })();
    inflight.set(query,promise);
    try{return await promise;}finally{inflight.delete(query);}
  }
  return async function search(request){
    if(request.method!=="POST" || request.headers.get("origin")!==new URL(request.url).origin) return json({message:"이 사이트에서 상품 검색을 시작해 주세요."},403);
    const key=getKey();
    if(!key) return json({code:"not_configured",message:"실시간 상품 검색이 아직 연결되지 않았어요."},503);
    const user=await getUser();
    if(!user?.userId) return json({code:"sign_in",message:"실제 상품을 검색하려면 로그인해 주세요."},401);
    let terms=[];
    try {
      const reader=request.body?.getReader();
      if(!reader) throw Error("empty");
      const decoder=new TextDecoder();let input="",bytes=0;
      while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>2400){void reader.cancel();throw Error("too-large");}input+=decoder.decode(value,{stream:true});}
      terms=normalizeTerms(JSON.parse(input+decoder.decode()).queries);
    } catch {}
    if(!terms.length) return json({message:"검색할 옷 종류를 확인해 주세요."},400);
    const time=now();
    if(time-rateWindow>=60000){rateWindow=time;requests=0;}
    for(const [id,usedAt] of recent) if(time-usedAt>=15000) recent.delete(id);
    if(recent.has(user.userId)||requests>=8) return json({message:"요청이 많아요. 잠시 뒤 다시 검색해 주세요."},429);
    recent.set(user.userId,time);requests++;
    const groups=await Promise.all(terms.map(async query=>{
      try{return {query,status:"ok",products:await offers(query,key)};}
      catch{return {query,status:"unavailable",products:[]};}
    }));
    return json({groups,checkedAt:new Date(time).toISOString()});
  };
}
