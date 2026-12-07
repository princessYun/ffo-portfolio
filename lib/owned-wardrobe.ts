// Store only opted-in garments on this browser. Person and try-on images never enter this store.
const dbName="ffo-owned-wardrobe";
const storeName="garments";
function openDb():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(dbName,1);
    request.onupgradeneeded=()=>request.result.createObjectStore(storeName,{keyPath:"id"});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error("wardrobe database is blocked"));
  });
}
async function withStore<T>(mode:IDBTransactionMode, perform:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const db=await openDb();
  try{
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(storeName,mode);
      const request=perform(tx.objectStore(storeName));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
      tx.onerror=()=>reject(tx.error);
    });
  }finally{db.close();}
}
export async function loadOwnedGarments<T>():Promise<T[]>{return withStore<T[]>("readonly",x=>x.getAll(undefined,12));}
export async function storeOwnedGarment<T extends {id:string}>(item:T){await withStore("readwrite",x=>x.put(item));}
export async function removeOwnedGarment(id:string){await withStore("readwrite",x=>x.delete(id));}
