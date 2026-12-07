"use client";

import { useState } from "react";
import { Footprints, Layers3, Search, Shirt, Video, X } from "lucide-react";
import { candidateSlotNames, shopSearchLinks, type VideoLook, type LookCandidate } from "../lib/video-look.mjs";

function CandidateCard({item}:{item:LookCandidate}) {
  const [query,setQuery]=useState(item.query);
  const Icon=item.slot==="shoes"?Footprints:item.slot==="outerwear"?Layers3:Shirt;
  return <article className={`look-candidate look-${item.slot}`}>
    <div className="candidate-illustration" aria-hidden="true">{item.slot==="bottoms"?<svg width="58" height="58" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M20 8h24l5 47H36l-4-31-4 31H15L20 8Z"/><path d="M20 16h24M32 8v16M20 17l7 8M44 17l-7 8"/></svg>:item.slot==="one-pieces"?<svg width="58" height="58" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="m24 8 8 4 8-4 7 12-9 6 11 30H15l11-30-9-6 7-12Z"/><path d="M26 26h12M25 9l3 9h8l3-9"/></svg>:<Icon size={58} strokeWidth={1.15}/>}<span>STYLE IDEA</span></div>
    <div className="candidate-content">
      <span className="candidate-slot">{candidateSlotNames[item.slot]} · 상품 선택 전</span>
      <h4>{item.term}</h4>
      <p className="candidate-source">{item.source==="video"?"영상 제목·설명에서 찾은 옷":"계절·분위기에 맞춰 보완한 옷"}</p>
      <label className="field">검색어<input value={query} maxLength={100} onChange={event=>setQuery(event.target.value)} aria-label={`${item.term} 쇼핑 검색어`}/></label>
      <div className="candidate-shops" aria-label={`${item.term} 쇼핑몰 검색`}>
        {shopSearchLinks(query.trim()||item.query).map(shop=><a key={shop.name} href={shop.url} target="_blank" rel="noopener noreferrer" aria-label={`${item.term} ${shop.name} 검색`}><Search size={14}/>{shop.name}</a>)}
      </div>
    </div>
  </article>;
}

export default function VideoLookBoard({look,onClear}:{look:VideoLook;onClear:()=>void}) {
  return <section className="video-look-board" id="video-look-board" tabIndex={-1} aria-labelledby="video-look-title">
    <div className="look-board-heading"><div><span className="step-label">FROM YOUR SELECTED VIDEO</span><h3 id="video-look-title">영상으로 만든 코디 후보</h3></div><button className="button subtle" onClick={onClear}><X size={17}/>후보 비우기</button></div>
    <a className="look-video-source" href={`https://www.youtube.com/watch?v=${encodeURIComponent(look.videoId)}`} target="_blank" rel="noopener noreferrer"><Video size={18}/><span>{look.title}</span></a>
    <p className="look-board-description">옷 {look.items.length}개를 한 번에 담았어요. 검색어를 바꾸거나 쇼핑몰을 골라 비슷한 상품을 찾아보세요.</p>
    <div className="look-candidate-grid">{look.items.map(item=><CandidateCard key={`${look.videoId}-${item.id}-${item.query}`} item={item}/>)}</div>
    <p className="notice">제목·설명에서 찾은 옷에 계절·분위기별 제안을 더한 조합으로, 영상 속 실제 착장과 다를 수 있어요. 사진·가격은 판매처에서 확인하고 마음에 드는 상품을 아래에 저장해 주세요.</p>
  </section>;
}
