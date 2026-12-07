"use client";

import { useEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import { CalendarDays, Camera, Check, CircleHelp, Download, Shirt as Hanger, ImagePlus, Layers3, Plus, Search, SlidersHorizontal, Sparkles, Trash2, Video, X } from "lucide-react";
import { buildSearchQuery, categoryNames, occasionNames, safeProductLink, seasonForDate, suggestLook, summarizeBudget } from "../lib/planner.mjs";
import { buildVideoLook, type VideoLook } from "../lib/video-look.mjs";
import VideoLookBoard from "./video-look-board";
import LiveProducts from "./live-products";
import { loadOwnedGarments, storeOwnedGarment, removeOwnedGarment } from "../lib/owned-wardrobe";
import type { ShoppingResult } from "../lib/product-search.mjs";
import { getDemoLooks, type DemoLook } from "../lib/demo-looks.mjs";

type Category = "tops" | "bottoms" | "one-pieces";
type Garment = { id:string; title:string; shop:string; url:string; price:number|null; image:string; category:Category; owned?:boolean };
type VideoItem = {id:string;title:string;channelTitle:string;publishedAt:string;thumbnail:string;url:string;viewCount?:number;outfitTerms?:string[]};
type Inspiration = {query:string;fetchedAt:string;videos:VideoItem[];keywords:string[]};
const FREE_DEMO = "https://huggingface.co/spaces/fashn-ai/fashn-vton-1.5";
const shops = [{name:"무신사",domain:"musinsa.com"},{name:"29CM",domain:"29cm.co.kr"},{name:"W컨셉",domain:"wconcept.co.kr"},{name:"네이버 쇼핑",domain:"shopping.naver.com"}];
const money=(n:number)=>new Intl.NumberFormat("ko-KR").format(n)+"원";
const displayDate=(s:string)=>new Date(s+"T12:00:00+09:00").toLocaleDateString("ko-KR",{month:"long",day:"numeric",weekday:"short"});
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());

async function readPhoto(file: File): Promise<string> {
  if(!["image/jpeg","image/png"].includes(file.type)) throw new Error("JPG 또는 PNG 사진을 선택해 주세요.");
  if(file.size>12*1024*1024) throw new Error("12MB 이하 사진을 선택해 주세요.");
  const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer());
  const valid=(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)||(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10);
  if(!valid) throw new Error("올바른 JPG 또는 PNG 사진이 아니에요.");
  const bitmap=await createImageBitmap(file,{imageOrientation:"from-image"});
  try {
    if(bitmap.width<100||bitmap.height<100||bitmap.width*bitmap.height>40000000) throw new Error("가로·세로 100px 이상, 4천만 화소 이하 사진을 사용해 주세요.");
    const ratio=Math.min(1,1536/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement("canvas");canvas.width=Math.round(bitmap.width*ratio);canvas.height=Math.round(bitmap.height*ratio);
    const ctx=canvas.getContext("2d");if(!ctx) throw new Error("사진을 불러오지 못했어요.");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL("image/jpeg",0.9);
    if(data.length>5.5*1024*1024) throw new Error("조금 더 작은 사진을 선택해 주세요.");
    return data;
  } finally {bitmap.close();}
}

async function responseJson<T>(response:Response):Promise<T> {
  const data:unknown=await response.json().catch(()=>({message:"응답을 읽을 수 없어요. 잠시 뒤 다시 시도해 주세요."}));
  if(!response.ok) {
    const message=data&&typeof data==="object"&&"message" in data&&typeof data.message==="string"?data.message:"요청을 처리하지 못했어요.";
    throw new Error(message);
  }
  return data as T;
}

export default function Planner() {
  const [date,setDate]=useState("");const [occasion,setOccasion]=useState("daily");const [gender,setGender]=useState("women");const [style,setStyle]=useState("미니멀");const [budget,setBudget]=useState("");
  const liveEnabled = false; // 공개 데모는 유료 검색을 호출하지 않아요.
  const [wardrobeReady,setWardrobeReady]=useState(false);
  const integrations = {youtube:false,tryon:false}; const connectionKnown = true;
  const [inspiration,setInspiration]=useState<Inspiration|null>(null);const [searchBusy,setSearchBusy]=useState(false);const [searchNotice,setSearchNotice]=useState("");
  const [videoLook,setVideoLook]=useState<VideoLook|null>(null);
  const [demo,setDemo]=useState<{label:string; budget:number|null; looks:DemoLook[]}|null>(null);
  const demoRef=useRef<HTMLElement>(null);
  type LiveState={busy:boolean; result?:ShoppingResult; note?:string; code?:string; queries:string[]; budget:number|null};
  const [live,setLive]=useState<LiveState|null>(null);
  const [videoProducts,setVideoProducts]=useState<LiveState|null>(null);
  const productController=useRef<AbortController|null>(null);
  const videoProductController=useRef<AbortController|null>(null);
  const [shopQuery,setShopQuery]=useState("니트 슬랙스");const [garments,setGarments]=useState<Garment[]>([]);const [selected,setSelected]=useState<string[]>([]);const [active,setActive]=useState("");
  const [person,setPerson]=useState("");const [result,setResult]=useState("");const [resultSource,setResultSource]=useState("");const [resultGarment,setResultGarment]=useState("");
  const [fittingBusy,setFittingBusy]=useState(false);const [fittingMessage,setFittingMessage]=useState("");const [consent,setConsent]=useState(false);
  const [modal,setModal]=useState<"garment"|"owned"|"help"|null>(null);const [formError,setFormError]=useState("");const [adding,setAdding]=useState(false);const [newPhoto,setNewPhoto]=useState("");const [toast,setToast]=useState("");
  const dialogRef=useRef<HTMLDialogElement>(null);const photoInput=useRef<HTMLInputElement>(null);const runController=useRef<AbortController|null>(null);const searchController=useRef<AbortController|null>(null);
  const selectedGarments=garments.filter(p=>selected.includes(p.id)&&!p.owned);const activeGarment=garments.find(p=>p.id===active);
  const limit=budget===""?null:Number(budget);const summary=summarizeBudget(selectedGarments,limit);const season=seasonForDate(date);const query=buildSearchQuery({date,occasion,gender,style});
  const hints=videoLook?.items.length?videoLook.items.map(item=>item.term):inspiration?.keywords.length?inspiration.keywords:(season==="여름"?["린넨 셔츠","가벼운 팬츠"]:season==="겨울"?["니트","코트","슬랙스"]:season==="봄"?["가디건","셔츠","데님"]:["니트","블레이저","슬랙스"]);

  useEffect(()=>{setDate(today());return()=>{runController.current?.abort();searchController.current?.abort();};},[]);
  useEffect(()=>{searchController.current?.abort();setSearchBusy(false);setInspiration(null);setVideoLook(null);setSearchNotice("");},[date,occasion,gender,style]);
  useEffect(()=>{if(videoLook){const board=document.getElementById("video-look-board");board?.focus({preventScroll:true});board?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"});}},[videoLook]);
  useEffect(()=>{
    let active=true;
    loadOwnedGarments<Garment>().then(items=>{
      if(active){setGarments(prev=>[...items.filter(x=>x.owned),...prev.filter(x=>!x.owned)]);}
    }).catch(()=>{if(active)setToast("이 브라우저에서 저장된 내 옷을 불러올 수 없어요.");})
      .finally(()=>{if(active)setWardrobeReady(true);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(""),5000);return()=>clearTimeout(timer);},[toast]);
  useEffect(()=>{const dialog=dialogRef.current;if(!dialog)return;if(modal&&!dialog.open)dialog.showModal();if(!modal&&dialog.open)dialog.close();},[modal]);

  function showDemo() {
    if (!season) return;
    setDemo({label:`${season} · ${occasionNames[occasion as keyof typeof occasionNames]} · ${style}`, budget:limit, looks:getDemoLooks({date,occasion,gender,style,budget:limit})});
  }
  useEffect(()=>{if(demo) demoRef.current?.focus();},[demo]);
  useEffect(()=>()=>{productController.current?.abort();videoProductController.current?.abort();},[]);
  useEffect(()=>{videoProductController.current?.abort();setVideoProducts(null);},[date,occasion,gender,style,budget]);
  useEffect(()=>{if(live?.busy) demoRef.current?.focus();},[live?.busy]);

  async function findProducts(queries:string[], fromVideo=false) {
    const setState=fromVideo?setVideoProducts:setLive;
    const ref=fromVideo?videoProductController:productController;
    ref.current?.abort();const controller=new AbortController();ref.current=controller;
    const unique=[...new Set(queries)].slice(0,5);
    const state={queries:unique,budget:limit};
    setState({...state,busy:true});
    try {
      const response=await fetch("/api/products",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({queries:unique}),signal:controller.signal});
      const data=await response.json();
      if(!controller.signal.aborted) setState(response.ok?{...state,busy:false,result:data}:{...state,busy:false,note:data.message,code:data.code});
    } catch {if(!controller.signal.aborted)setState({...state,busy:false,note:"상품 검색을 완료하지 못했어요. 잠시 뒤 다시 시도해 주세요."});}
  }
  function searchOutfit(event:FormEvent) {
    event.preventDefault();
    if(!season) return;
    const look=getDemoLooks({date,occasion,gender,style,budget:null})[0];
    if(!look) return;
    if(!liveEnabled){showDemo();return;}
    setDemo(null);
    const target=gender==="men"?"남성":"여성";
    void findProducts(look.pieces.map(piece=>`${target} ${piece.name}`));
  }
  function showProductState(state:LiveState|null,video=false) {
    if(!state) return null;
    if(state.busy) return <p className="notice" role="status">쇼핑몰에서 실제 상품을 찾고 있어요…</p>;
    if(state.result) return <LiveProducts result={state.result} budget={state.budget} video={video} queries={state.queries}/>;
    return <div className="notice" role="status">{state.note}</div>;
  }

  async function searchVideos() {
    if(!season){setSearchNotice("외출 날짜를 올바르게 선택해 주세요.");return;}
    setShopQuery(hints.slice(0,2).join(" "));
    if(!integrations.youtube){setSearchNotice("공개 데모는 자동 영상 검색에 연결되어 있지 않아요. 아래 버튼으로 유튜브에서 같은 조건을 직접 검색할 수 있어요.");return;}
    searchController.current?.abort();const controller=new AbortController();searchController.current=controller;setSearchBusy(true);setSearchNotice("");
    try {const data=await responseJson<Inspiration>(await fetch("/api/youtube",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({date,occasion,gender,style}),signal:controller.signal}));if(controller.signal.aborted)return;setInspiration(data);if(data.keywords?.length)setShopQuery(data.keywords.slice(0,2).join(" "));if(!data.videos?.length)setSearchNotice("검색 조건에 맞는 영상이 없어요. 분위기를 바꿔 다시 찾아보세요.");}
    catch(e){if(!controller.signal.aborted)setSearchNotice(e instanceof Error?e.message:"검색하지 못했어요.");}finally{if(!controller.signal.aborted)setSearchBusy(false);}
  }
  function openAdd(owned=false){setFormError("");setNewPhoto("");setModal(owned?"owned":"garment");}
  async function deleteGarment(item:Garment){
    if(item.owned){try{await removeOwnedGarment(item.id);}catch{setToast("내 옷을 삭제하지 못했어요. 다시 시도해 주세요.");return;}}
    setGarments(prev=>prev.filter(x=>x.id!==item.id));
    setSelected(prev=>prev.filter(x=>x!==item.id));
    if(active===item.id){setActive("");setResult("");setConsent(false);}
  }
  function chooseVideo(video:VideoItem){
    const look=buildVideoLook(video,{date,occasion:occasion==="wedding"?"wedding":occasion==="date"?"date":"daily",gender:gender==="men"?"men":"women",style,budget:limit});
    setVideoLook(look);setShopQuery(look.items.slice(0,2).map(item=>item.term).join(" "));
    if(liveEnabled)void findProducts(look.items.map(item=>item.query),true);
    setToast(`코디 후보 ${look.items.length}개를 보드에 담았어요. 각 옷의 쇼핑몰 검색을 열어보세요.`);
  }
  async function chooseGarment(event:ChangeEvent<HTMLInputElement>){const file=event.target.files?.[0];if(!file)return;setAdding(true);setFormError("");try{setNewPhoto(await readPhoto(file));}catch(e){setFormError((e as Error).message);setNewPhoto("");}finally{setAdding(false);event.target.value="";}}
  async function addGarment(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(adding)return;const owned=modal==="owned";const fields=new FormData(event.currentTarget);const title=String(fields.get("title")||"").trim();const url=safeProductLink(String(fields.get("url")||"").trim());const raw=String(fields.get("price")||"").trim();const price=raw===""?null:Number(raw);const category=String(fields.get("category")) as Category;
    if(!title||(!owned&&!url)||!newPhoto){setFormError(owned?"옷 이름과 사진을 추가해 주세요.":"상품명, HTTPS 상품 링크, 상품 사진을 모두 추가해 주세요.");return;}
    if(!Object.hasOwn(categoryNames,category)||(price!==null&&(!Number.isFinite(price)||price<0||price>100000000))){setFormError("상품 종류와 가격을 확인해 주세요.");return;}
    if(garments.filter(x=>Boolean(x.owned)===owned).length>=12){setFormError("내 옷과 쇼핑 상품은 각각 12개까지 담을 수 있어요.");return;}
    const id=crypto.randomUUID();
    const shop=owned?"내 옷":String(fields.get("shop")||"").trim()||new URL(url!).hostname.replace(/^www\./,"");
    const item={id,title,shop,url:url||"",price:owned?null:price,image:newPhoto,category,owned};
    if(owned){
      setAdding(true);
      try{await storeOwnedGarment(item);}
      catch{setFormError("이 브라우저에 저장할 수 없어요. 저장 공간이나 비공개 모드 설정을 확인해 주세요.");return;}
      finally{setAdding(false);}
    }
    setGarments(prev=>[...prev,item]);setActive(id);setResult("");setConsent(false);setModal(null);setNewPhoto("");setToast(owned?"내 옷을 이 브라우저의 장롱에 저장했어요.":"쇼핑 후보를 저장했어요.");
  }
  function toggle(id:string){if(fittingBusy)return;setSelected(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);setActive(id);}
  function recommend(){const ids=suggestLook(garments.filter(x=>!x.owned),hints,limit);if(!ids.length){setToast("예산에 맞는 상의·하의 또는 원피스 조합을 만들 수 없어요. 상품과 가격을 더해 주세요.");return;}setSelected(ids);setActive(ids[0]);const unknown=garments.filter(p=>ids.includes(p.id)).some(p=>p.price===null);setToast(unknown?"등록한 상품으로 조합했어요. 가격이 없는 상품은 예산 확인이 필요해요.":"등록한 상품 안에서 키워드와 예산을 참고해 조합했어요.");}
  async function loadPerson(event:ChangeEvent<HTMLInputElement>){const file=event.target.files?.[0];if(!file)return;try{setPerson(await readPhoto(file));setResult("");setFittingMessage("");setConsent(false);}catch(e){setFittingMessage((e as Error).message);}finally{event.target.value="";}}
  async function importResult(event:ChangeEvent<HTMLInputElement>){const file=event.target.files?.[0];if(!file)return;try{setResult(await readPhoto(file));setResultSource("직접 가져온 착장 이미지");setResultGarment(activeGarment?.title||"");setFittingMessage("가져온 이미지를 이 페이지에서 확인할 수 있어요.");}catch(e){setFittingMessage((e as Error).message);}finally{event.target.value="";}}
  async function generate(){
    if(fittingBusy||!person||!activeGarment||!consent||!integrations.tryon)return;
    const controller=new AbortController();runController.current=controller;const garment=activeGarment;setFittingBusy(true);setResult("");setFittingMessage("사진을 전달하고 있어요. 생성 버튼을 다시 누르지 않아도 됩니다.");
    try {
      const job=await responseJson<{id:string;token:string}>(await fetch("/api/tryon",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({personImage:person,garmentImage:garment.image,category:garment.category,consent:true}),signal:controller.signal}));
      const started=Date.now();while(!controller.signal.aborted&&Date.now()-started<300000){await new Promise(resolve=>setTimeout(resolve,2000));if(controller.signal.aborted)break;const status=await responseJson<{status:string;image?:string;message?:string}>(await fetch(`/api/tryon?id=${encodeURIComponent(job.id)}&token=${encodeURIComponent(job.token)}`,{signal:controller.signal,cache:"no-store"}));if(status.status==="completed"){if(!status.image?.startsWith("data:image/"))throw new Error("완료된 이미지를 받지 못했어요.");setResult(status.image);setResultSource("FASHN API로 생성한 착장 이미지");setResultGarment(garment.title);setFittingMessage("가상 착장이 완성됐어요.");return;}if(status.status==="failed")throw new Error(status.message||"이미지 생성에 실패했어요. 사진을 확인해 주세요.");setFittingMessage(status.status==="in_queue"?"생성 차례를 기다리고 있어요.":"사진에 선택한 옷을 입히고 있어요.");}
      if(!controller.signal.aborted)throw new Error("응답이 늦어 확인을 멈췄어요. 이미 시작한 작업은 과금될 수 있으므로 바로 새로 생성하지 마세요.");
    }catch(e){if(!controller.signal.aborted)setFittingMessage((e as Error).message);}finally{if(!controller.signal.aborted)setFittingBusy(false);}
  }

  return <div className="app-shell">
    <a className="sr-only" href="#planner">본문 바로가기</a>
    <header className="masthead"><div className="header-inner"><a className="brand" href="#">FFO<span className="brand-sub">Fit for the Occasion</span></a><nav className="main-nav" aria-label="주요 메뉴"><a href="#planner">그날의 코디</a><a href="#wardrobe">나의 장롱</a></nav><button className="header-action" onClick={()=>setModal("help")}><CircleHelp size={18}/> 이용 안내</button></div></header>
    <main>
      <section className="hero hero-text-only" aria-labelledby="hero-title"><div className="hero-copy"><p className="eyebrow">Fit for the Occasion</p><h1 id="hero-title">약속과 예산에 맞는<br/><em>코디를 찾아보세요.</em></h1><p className="hero-description">약속에 맞는 코디를 찾고, 여러 쇼핑몰의 옷을 한곳에.<br/>마음에 드는 조합을 사진으로 먼저 만나보세요.</p><div className="hero-tags"><span><CalendarDays size={16}/> 날짜별 코디</span><span><Layers3 size={16}/> 여러 쇼핑몰 비교</span><span><Camera size={16}/> 무료 데모 체험</span></div></div></section>
      <section className="workspace" id="planner" aria-label="날짜별 코디 계획">
        <aside className="plan-panel"><div className="section-topline"><span className="step-label">PLAN YOUR DAY</span><SlidersHorizontal size={19}/></div><h2>어떤 하루인가요?</h2><p>그날의 상황과 원하는 분위기를 골라주세요.</p><form className="plan-form" onSubmit={searchOutfit}><label className="field">외출 날짜<input type="date" aria-label="외출 날짜" value={date} onInput={e=>setDate(e.currentTarget.value)} min="2000-01-01" max="2100-12-31" required/></label><label className="field">어떤 약속인가요?<select value={occasion} onChange={e=>setOccasion(e.target.value)}>{Object.entries(occasionNames).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><fieldset><legend>스타일 기준</legend><div className="segmented">{[{id:"women",text:"여성 코디"},{id:"men",text:"남성 코디"}].map(o=><button key={o.id} type="button" aria-pressed={gender===o.id} onClick={()=>setGender(o.id)}>{o.text}</button>)}</div></fieldset><label className="field">원하는 분위기<select value={style} onChange={e=>setStyle(e.target.value)}>{["미니멀","캐주얼","단정한","로맨틱","스트리트"].map(s=><option key={s}>{s}</option>)}</select></label><label className="field">코디 전체 예산<select value={budget} onChange={e=>setBudget(e.target.value)}><option value="">정하지 않았어요</option><option value="100000">10만원 이하</option><option value="200000">20만원 이하</option><option value="300000">30만원 이하</option><option value="500000">50만원 이하</option></select></label><button className="button primary" type="submit"><Sparkles size={18}/> 코디 추천 보기</button><small>날짜는 계절 선택에 사용합니다.<br/>날씨 예보는 아직 연결되지 않았어요.</small></form></aside>
        <div className="planner-output">
          <section className="demo-looks" ref={demoRef} tabIndex={-1} aria-labelledby="demo-looks-title">
            <div className="section-topline"><span className="step-label">FFO EDIT</span><span className="status-chip">{liveEnabled?"판매처 상품 검색":"포트폴리오 데모"}</span></div>
            <h2 id="demo-looks-title">오늘의 코디 추천</h2>
            {showProductState(live)}
            {liveEnabled&&<button type="button" className="button subtle" onClick={showDemo}>시연용 예시 보기</button>}
            {demo&&<p className="demo-note">아래는 시연용 구성과 예시 가격이며 실제 판매 상품이 아닙니다.</p>}
            {demo ? <>
              <p className="demo-conditions">{demo.label}{demo.budget!==null ? ` · ${money(demo.budget)} 이하` : ""}</p>
              {demo.looks[0] && <p className="demo-note">{demo.looks[0].seasonAdvice}</p>}
              {demo.looks.length ? <div className="demo-grid">{demo.looks.map(look=><article className="demo-card" key={look.id}>
                <h3>{look.title}</h3><p>{look.reason}</p>
                <ul>{look.pieces.map(piece=><li key={piece.name}><img src={piece.image} alt="" width={44} height={52} loading="lazy"/><span>{piece.name}</span><strong>{money(piece.price)}</strong></li>)}</ul>
                <div className="demo-total"><span>예시 합계</span><strong>{money(look.total)}</strong></div>
                <a href="#shopping-tools" className="demo-find" onClick={()=>{setShopQuery(look.pieces.map(p=>p.name).slice(0,2).join(" "));const panel=document.getElementById("shopping-tools");if(panel instanceof HTMLDetailsElement)panel.open=true;}}>비슷한 옷 찾아보기</a>
              </article>)}</div> : <p className="notice" role="status">이 예산에 맞는 샘플 조합이 없어요. 예산을 높이거나 다른 약속을 선택해 보세요.</p>}
            </> : !live ? <p className="demo-conditions">약속과 예산을 고른 뒤 ‘코디 추천 보기’를 눌러보세요.</p> : null}
          </section>
        <div className="video-panel"><div className="section-topline"><span className="step-label">YOUTUBE INSPIRATION</span><span className="status-chip">{integrations.youtube?"영상 검색 연결됨":"직접 검색 가능"}</span></div><div className="section-heading"><div><h2>{date&&season?`${displayDate(date)}, ${occasionNames[occasion]} 코디` : "그날에 어울리는 코디 영감"}</h2><p>유튜브의 패션 영상을 참고해 스타일을 찾아보세요.</p></div><Video size={25}/></div><div className="keywords" aria-label={videoLook?"선택한 영상의 코디 후보":inspiration?.keywords.length?"영상에서 찾은 키워드":"계절별 기본 제안"}><span>{videoLook?"선택한 영상의 코디 후보":inspiration?.keywords.length?"영상 제목 키워드":"계절별 기본 제안"}</span>{hints.map(k=><button className="chip" key={k} onClick={()=>setShopQuery(k)}>{k}</button>)}</div>
          {inspiration?.videos.length?<><p className="video-selection-guide">마음에 드는 영상의 ‘이 영상으로 코디 만들기’를 누르면 후보가 한 번에 담겨요.</p><div className="video-grid">{inspiration.videos.map(v=><article className={`video-card ${videoLook?.videoId===v.id?"is-chosen":""}`} key={v.id}><a className="video-watch" href={v.url} target="_blank" rel="noopener noreferrer" aria-label={`${v.title} 유튜브에서 보기`}><div className="video-thumb"><img src={v.thumbnail} alt=""/><span>YOUTUBE</span></div><h3>{v.title}</h3></a><p>{v.channelTitle}</p><span className="video-meta">{new Date(v.publishedAt).toLocaleDateString("ko-KR")}{typeof v.viewCount==="number"?` · 조회 ${new Intl.NumberFormat("ko-KR").format(v.viewCount)}회`:""}</span><button className={`button ${videoLook?.videoId===v.id?"primary":"secondary"} video-choose`} onClick={()=>chooseVideo(v)} aria-label={`${v.title} 이 영상으로 코디 만들기`} aria-pressed={videoLook?.videoId===v.id}>{videoLook?.videoId===v.id?<Check size={16}/>:<Sparkles size={16}/>}이 영상으로 코디 만들기</button></article>)}</div><p className="notice">확인 {new Date(inspiration.fetchedAt).toLocaleString("ko-KR")} · 제목·설명의 옷 종류를 참고합니다. 영상 화면을 분석하거나 실제 상품을 식별한 결과는 아닙니다.</p></>:<div className="empty-state"><div className="empty-icon"><Video size={29}/></div><h3>좋아하는 코디의 시작, 참고 영상</h3><p>선택한 날짜의 계절과 분위기로 검색어를 준비했어요.<br/>자동 검색 연결 전에도 유튜브에서 직접 찾아볼 수 있어요.</p><span className="chip">{query}</span></div>}
          {searchNotice&&<p className="notice warning" role="status">{searchNotice}</p>}<div className="inline-actions">{integrations.youtube&&<button type="button" className="button secondary" onClick={searchVideos} disabled={searchBusy}><Search size={17}/>{searchBusy?"영상을 찾고 있어요":"참고 영상 검색"}</button>}<a className="button secondary" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`} target="_blank" rel="noopener noreferrer"><Video size={17}/> 유튜브에서 직접 보기</a><span>최근 영상은 현재 시점을 기준으로 검색합니다.</span></div>
        </div>
        </div>
      </section>
      <section className="outfit-section my-wardrobe" id="wardrobe" aria-labelledby="wardrobe-title"><div className="section-topline"><span className="step-label">MY WARDROBE</span><span>내 옷 {garments.filter(p=>p.owned).length}/12개</span></div><div className="section-heading"><div><h2 id="wardrobe-title">나의 장롱</h2><p>실제로 갖고 있는 옷을 사진으로 담고, 여기서 골라 가상으로 입어보세요.</p></div><button className="button primary" onClick={()=>openAdd(true)} disabled={fittingBusy||!wardrobeReady}><Plus size={18}/> 내 옷 등록</button></div>
        <h3 className="saved-products-heading">등록한 옷과 쇼핑 후보</h3><div className="wardrobe-grid">{garments.map(p=><article className={`garment-card ${selected.includes(p.id)?"is-selected":""}`} key={p.id}><div className="garment-photo"><button onClick={()=>toggle(p.id)} disabled={fittingBusy} aria-pressed={selected.includes(p.id)} aria-label={`${p.title} 코디 ${selected.includes(p.id)?"제외":"선택"}`}><img src={p.image} alt={p.title}/><span className="garment-select">{selected.includes(p.id)?<Check size={17}/>:<Plus size={17}/>}</span></button><button className="remove-button" disabled={fittingBusy} aria-label={`${p.title} 삭제`} onClick={()=>void deleteGarment(p)}><Trash2 size={16}/></button></div><div className="garment-info"><span>{p.shop} · {categoryNames[p.category]}</span><h3>{p.title}</h3>{!p.owned&&<><p className="garment-price">{p.price!==null?money(p.price):"가격 미입력"}</p><a href={p.url} target="_blank" rel="noopener noreferrer">상품 원문 보기</a></>}<button className="button subtle" onClick={()=>{setActive(p.id);setResult("");setConsent(false);document.getElementById("fitting")?.scrollIntoView({behavior:"smooth"});}} disabled={fittingBusy}>이 옷 입어보기</button></div></article>)}<button className="add-card" onClick={()=>openAdd(true)} disabled={fittingBusy||!wardrobeReady}><div className="empty-icon"><Hanger size={30}/></div><strong>내 옷 등록</strong><span>옷 사진만 있으면 판매 링크 없이 등록 가능</span><Plus size={21}/></button></div>
        <p className="demo-note">내 옷의 사진은 이 브라우저에만 저장돼요. 다른 기기와 동기화되지 않으며 장롱에서 지울 수 있어요.</p>
        <details className="wardrobe-shopping" id="shopping-tools" open={videoLook?true:undefined}><summary>쇼핑 후보 찾기·추가</summary>
          <button className="button secondary" onClick={()=>openAdd()} disabled={fittingBusy}><Plus size={18}/> 쇼핑몰 상품 추가</button>
        {videoLook?<><VideoLookBoard look={videoLook} onClear={()=>{videoProductController.current?.abort();setVideoLook(null);setVideoProducts(null);}}/>{showProductState(videoProducts,true)}</>:<div className="look-board-prompt"><Sparkles size={22}/><div><strong>영상 하나로 코디 후보를 한 번에</strong><p>위에서 영상을 찾고 ‘이 영상으로 코디 만들기’를 선택해 보세요.</p></div><a className="button secondary" href="#planner">영상 고르기</a></div>}
        <div className="shopping-discovery"><label className="field" htmlFor="shop-query">찾아볼 옷<input id="shop-query" value={shopQuery} maxLength={80} onChange={e=>setShopQuery(e.target.value)} placeholder="예: 아이보리 니트, 와이드 슬랙스"/></label><div className="mall-links" aria-label="쇼핑몰별 외부 웹 검색">{shops.map(shop=><a key={shop.domain} href={`https://www.google.com/search?q=${encodeURIComponent(`site:${shop.domain} ${shopQuery||query}`)}`} target="_blank" rel="noopener noreferrer">{shop.name}<span>웹 검색</span></a>)}</div><p>검색 결과는 새 탭에서 열립니다. 마음에 드는 상품의 링크·사진·가격을 직접 추가하세요. 자동 상품 수집은 아직 연결되지 않았어요.</p></div>
        <div className="budget-summary"><div><span>선택한 쇼핑 후보 {selectedGarments.length}개의 가격 합계</span><strong>{money(summary.knownTotal)}{summary.unknownCount>0&&<small> + 가격 미입력 {summary.unknownCount}개</small>}</strong><p>{summary.overBudget?`예산 ${money(limit!)}을 넘었어요.`:summary.unknownCount?"모든 가격을 입력하면 예산과 비교할 수 있어요.":"배송비·옵션 추가금은 포함하지 않습니다. 실제 가격은 판매처에서 확인하세요."}</p></div><button className="button secondary" onClick={recommend} disabled={fittingBusy||!garments.some(x=>!x.owned)}><Sparkles size={17}/> 모은 옷으로 조합하기</button></div>
        </details>
      <section className="fitting-section" id="fitting" aria-labelledby="fitting-title"><div className="section-topline"><span className="step-label">MY VIRTUAL FITTING</span><span className="status-chip">무료 데모로 시작</span></div><div className="section-heading"><div><h3 id="fitting-title">가상으로 입어보기</h3><p>장롱에서 옷 한 벌을 고르고 인물 사진을 준비해 주세요.</p></div><Camera size={26}/></div><div className="fitting-layout"><div className="fitting-inputs"><div className="photo-pair"><div><h3>나의 사진</h3><button className="upload-zone" onClick={()=>photoInput.current?.click()} disabled={fittingBusy} aria-label="인물 사진 선택">{person?<img className="image-preview" src={person} alt="선택한 인물 사진"/>:<span className="upload-placeholder"><Camera size={30}/><strong>인물 사진 추가</strong><span>정면 전신 사진 권장</span></span>}</button><input ref={photoInput} className="sr-only" type="file" accept="image/jpeg,image/png" onChange={loadPerson} disabled={fittingBusy} aria-label="인물 사진 업로드"/>{person&&<button className="button subtle" onClick={()=>{setPerson("");setResult("");setConsent(false);}} disabled={fittingBusy}>사진 지우기</button>}</div><div><h3>입어볼 옷</h3><div className="upload-zone">{activeGarment?<img className="image-preview" src={activeGarment.image} alt={activeGarment.title}/>:<span className="upload-placeholder"><Hanger size={30}/><strong>나의 장롱에서 선택</strong><span>한 번에 옷 한 벌</span></span>}</div><label className="field"><span className="sr-only">입어볼 상품 선택</span><select value={active} onChange={e=>{setActive(e.target.value);setResult("");setConsent(false);}} disabled={fittingBusy}><option value="">상품을 선택해 주세요</option>{garments.map(p=><option key={p.id} value={p.id}>{p.shop} · {p.title}</option>)}</select></label>{activeGarment&&<a className="button subtle" href={activeGarment.image} download="ffo-garment.jpg"><Download size={16}/> 선택한 옷 사진 저장</a>}</div></div>
          <div className="free-demo-guide"><h3>무료로 입어보는 방법</h3><ol><li>무료 데모를 열고 인물 사진과 선택한 옷 사진을 직접 올립니다.</li><li>옷 종류를 고른 뒤 <strong>Try On</strong>을 누릅니다.</li><li>완성 이미지를 저장하고 이곳으로 가져옵니다.</li></ol><p>외부 Hugging Face 데모에는 대기열과 무료 이용량 제한이 있습니다. 사진은 이 사이트에서 자동 전송하지 않으며, 데모에 직접 업로드할 때 해당 서비스로 전달됩니다.</p><div className="inline-actions"><a className="button primary" href={FREE_DEMO} target="_blank" rel="noopener noreferrer">무료 가상 착장 열기</a><label className="button secondary"><ImagePlus size={17}/> 결과 이미지 가져오기<input className="sr-only" type="file" accept="image/jpeg,image/png" onChange={importResult} disabled={fittingBusy} aria-label="착장 결과 이미지 가져오기"/></label></div></div>
          {integrations.tryon&&<div className="api-generation"><h3>연결된 API로 이곳에서 생성</h3><label className="consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} disabled={fittingBusy}/> 두 사진을 FASHN으로 전송하고, 유료 API 크레딧을 사용해 착장 이미지 1장을 생성하는 데 동의합니다.</label><button className="button secondary" onClick={generate} disabled={fittingBusy||!person||!activeGarment||!consent}>{fittingBusy?"가상 착장 생성 중":"API로 착장 1장 생성"}</button></div>}
          <p className="notice">인물 사진과 가상 착장 결과는 장롱에 저장하지 않으며 새로고침하면 사라져요. 등록한 내 옷의 사진만 이 브라우저에 남아요. 가상 착장은 디자인 참고용이며, 실제 사이즈·착용감을 계산하지 않습니다.</p>{fittingMessage&&<p className="notice" role="status">{fittingMessage}</p>}
        </div><div className="fitting-result">{result?<><div className="result-toolbar"><span>{resultSource}</span><a className="button subtle" href={result} download="scene-tryon.jpg"><Download size={17}/> 저장</a></div><img className="result-image" src={result} alt={`${resultGarment||"선택한 옷"}의 착장 결과`}/><p>{resultGarment}</p></>:<div className="result-empty"><div className="empty-icon"><Sparkles size={32}/></div><span>YOUR NEXT LOOK</span><h3>{fittingBusy?"새로운 장면을 만들고 있어요":"이곳에서 착장 결과를 만나보세요"}</h3><p>{fittingBusy?fittingMessage:"무료 데모에서 만든 결과를 가져오거나, API가 연결되면 이곳에서 생성할 수 있어요."}</p><div className="result-outline" aria-hidden="true"><svg viewBox="0 0 220 280" fill="none"><circle cx="110" cy="39" r="22"/><path d="M87 69 62 81 38 143 59 153 83 111 78 180 88 254h18l4-64 5 64h18l10-74-6-69 24 42 21-10-24-62-25-12"/></svg></div></div>}</div></div></section></section>
    </main><footer className="footer"><a className="brand" href="#">FFO</a><p>나의 하루를 위한, 나만의 스타일 편집.</p><div><button onClick={()=>setModal("help")}>이용·연결 안내</button></div></footer>
    <dialog className="modal" ref={dialogRef} onCancel={()=>setModal(null)} onClose={()=>setModal(null)} onClick={e=>{if(e.target===dialogRef.current){const r=dialogRef.current.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)setModal(null);}}}>
      <div className="modal-header"><h2>{modal==="owned"?"내 옷 등록":modal==="garment"?"쇼핑몰 상품 추가":"FFO 이용 안내"}</h2><button className="remove-button" aria-label="창 닫기" onClick={()=>setModal(null)}><X size={22}/></button></div>
      {modal==="garment"||modal==="owned"?<form className="modal-form" onSubmit={addGarment}><p>{modal==="owned"?"실제로 가진 옷의 사진을 올려주세요. 배경이 단순하고 옷이 잘 보이는 사진이 좋아요.":"비교하려는 상품의 링크와 사진을 직접 추가해 주세요."}</p><label className="field">{modal==="owned"?"옷 이름":"상품명"}<input name="title" maxLength={100} placeholder="예: 울 브이넥 니트" required/></label>{modal==="garment"&&<><label className="field">상품 링크<input name="url" type="url" maxLength={2000} placeholder="https://쇼핑몰주소/상품" required/></label><div className="form-grid"><label className="field">쇼핑몰 이름<input name="shop" maxLength={40} placeholder="예: 무신사"/></label><label className="field">가격 (원)<input name="price" type="number" min="0" max="100000000" step="1" placeholder="선택 입력"/></label></div></>}<label className="field">옷 종류<select name="category">{Object.entries(categoryNames).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label className="field">옷 사진 (JPG·PNG)<input type="file" accept="image/jpeg,image/png" onChange={chooseGarment} disabled={adding} aria-label="상품 사진 선택"/></label>{newPhoto&&<img className="new-garment-preview" src={newPhoto} alt="추가할 상품 사진"/>}<p className="notice">{modal==="owned"?"이 브라우저에만 저장돼요. 인물 사진 대신 옷만 나온 사진을 올려 주세요.":"입력한 쇼핑 후보는 새로고침하면 사라져요."}</p>{formError&&<p className="form-error" role="alert">{formError}</p>}<button className="button primary" type="submit" disabled={adding}>{adding?"저장 준비 중":modal==="owned"?"나의 장롱에 저장":"쇼핑 후보 저장"}</button></form>:<div className="modal-form"><p>날짜에 맞는 스타일을 찾고, 여러 쇼핑몰의 옷을 모아 입어보는 개인 코디 플래너입니다.</p><ul className="connection-list"><li><strong>유튜브 자동 검색</strong><span>{!connectionKnown?"연결 상태 확인 중":integrations.youtube?"연결됨":"공개 데모 · 직접 검색 가능"}</span></li><li><strong>여러 쇼핑몰</strong><span>영상별 코디 후보 자동 생성·쇼핑몰별 검색</span></li><li><strong>무료 가상 착장</strong><span>공개 데모에서 생성 후 결과 이미지 가져오기</span></li><li><strong>사이트 내 자동 착장</strong><span>{integrations.tryon?"유료 API 연결됨 · 실행마다 동의 필요":"공개 데모에서는 미지원"}</span></li><li><strong>날씨</strong><span>미연결 · 날짜의 계절만 참고</span></li></ul><p className="notice">입력한 사진은 새로고침하면 사라집니다. 외부 데모에 직접 올리거나 API 생성을 선택하기 전에는 외부 합성 서비스로 전달하지 않습니다.</p><div className="inline-actions"><a className="button secondary" href={FREE_DEMO} target="_blank" rel="noopener noreferrer">공식 무료 데모</a></div><p className="notice">시연용 이미지는 가상의 의류 일러스트입니다.</p></div>}
    </dialog>{toast&&<div className="toast" role="status">{toast}</div>}
  </div>;
}
