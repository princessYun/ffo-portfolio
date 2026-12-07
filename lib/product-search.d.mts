export type Offer = {name:string;shop:string;url:string;price:number;image:string|null};
export type ProductGroup = {query:string;status:"ok"|"unavailable";products:Offer[]};
export type ShoppingResult = {groups:ProductGroup[];checkedAt:string};
export function makeShoppingSearch(input:{getKey:()=>string|undefined;getUser:()=>Promise<{userId:string}|null>;fetcher?:typeof fetch;now?:()=>number}):(request:Request)=>Promise<Response>;
export function assembleLooks(parts:{query:string}[],groups:ProductGroup[],budget?:number|null):{items:Offer[];total:number;shopCount:number}[];
