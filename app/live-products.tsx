"use client";
import { assembleLooks, type Offer, type ShoppingResult } from "../lib/product-search.mjs";
const won=(n:number)=>new Intl.NumberFormat("ko-KR").format(n)+"원";
function Product({offer}:{offer:Offer}) {
  return <li className="live-offer">
    {offer.image?<img src={offer.image} alt="" loading="lazy" referrerPolicy="no-referrer" />:<span aria-hidden="true" className="live-thumb-empty"/>}
    <div><a href={offer.url} target="_blank" rel="noopener noreferrer">{offer.name}</a><small>{offer.shop} · {won(offer.price)}</small></div>
  </li>;
}
export default function LiveProducts({result,budget,video,queries}:{result:ShoppingResult;budget:number|null;video:boolean;queries:string[]}) {
  const outfits=assembleLooks(queries.map(query=>({query})),result.groups,budget);
  return <div className="live-products">
    {video&&<p className="notice">영상 제목·설명과 코디 키워드로 찾은 비슷한 상품이에요. 영상 속 제품과 같다고 확인한 것은 아니에요.</p>}
    <p className="demo-note">검색 당시 표시가로 계산했어요. 재고, 옵션, 배송비와 결제 가격은 판매처에서 확인해 주세요.</p>
    {outfits.length>0?<div className="demo-grid">{outfits.map((outfit,i)=><article key={outfit.items.map(x=>x.url).join("|")} className="demo-card">
      <h3>{video?"영상과 비슷한 조합":"추천 코디"} {i+1}</h3><ul>{outfit.items.map(item=><Product key={item.url} offer={item}/>)}</ul>
      <div className="demo-total"><span>상품 합계 · 판매처 {outfit.shopCount}곳</span><strong>{won(outfit.total)}</strong></div>
    </article>)}</div>:<p className="notice" role="status">{result.groups.some(g=>g.status==="unavailable")?"일부 쇼핑 검색이 응답하지 않아 완성 코디를 만들지 못했어요.":"판매처 링크와 원화 가격이 확인되고 예산에 맞는 완성 조합이 없어요."} 아래에서 찾은 상품은 따로 볼 수 있어요.</p>}
    {(video||!outfits.length)&&<details><summary>옷별로 찾은 상품 보기</summary><div className="demo-grid">{result.groups.map(group=><article className="demo-card" key={group.query}><h3>{group.query}</h3>
      {group.products.length?<ul>{group.products.slice(0,3).map(p=><Product key={p.url} offer={p}/>)}</ul>:<p>{group.status==="unavailable"?"지금 조회할 수 없어요.":"판매처 링크와 가격이 확인된 검색 결과가 없어요."}</p>}
    </article>)}</div></details>}
  </div>;
}
