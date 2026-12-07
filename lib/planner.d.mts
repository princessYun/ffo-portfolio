export const occasionNames: Record<string,string>;
export const categoryNames: Record<string,string>;
export function seasonForDate(date: string): string | null;
export function buildSearchQuery(input?:{date?:string;occasion?:string;gender?:string;style?:string}):string;
export function safeProductLink(value:string):string|null;
export function summarizeBudget(items:Array<{price:number|null}>,budget:number|null):{knownTotal:number;unknownCount:number;overBudget:boolean};
export function suggestLook(items:Array<{id:string;title:string;category:string;price:number|null}>,keywords?:string[],budget?:number|null):string[];
