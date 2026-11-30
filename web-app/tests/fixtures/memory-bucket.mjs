export class MemoryBucket {
 constructor(){this.objects=new Map();this.puts=0;}
 async head(key){const item=this.objects.get(key);return item?{key,size:item.bytes.length,etag:item.etag,uploaded:item.uploaded,customMetadata:item.options.customMetadata}:null;}
 async get(key){const item=this.objects.get(key);return item?{body:item.bytes.slice(),etag:item.etag,uploaded:item.uploaded,httpMetadata:item.options.httpMetadata,customMetadata:item.options.customMetadata}:null;}
 async put(key,bytes,options={}){
  const previous=this.objects.get(key);
  const {etagDoesNotMatch,etagMatches}=options.onlyIf??{};
  if(etagDoesNotMatch==='*'&&previous||etagMatches&&previous?.etag!==etagMatches)return null;
  const etag=String(++this.puts);
  const data=bytes instanceof ReadableStream ? await new Response(bytes).arrayBuffer() : bytes;
  this.objects.set(key,{bytes:new Uint8Array(data).slice(),options,uploaded:new Date(),etag});
  return {key,etag};
 }
 async list({prefix="",limit=1000,cursor}={}){
  const keys=[...this.objects.keys()].filter(key=>key.startsWith(prefix)&&(!cursor||key>cursor)).sort();
  return {objects:keys.slice(0,limit).map(key=>({key,...this.objects.get(key),customMetadata:this.objects.get(key).options.customMetadata})),truncated:keys.length>limit,cursor:keys.length>limit?keys[limit-1]:null};
 }
 async delete(keys){for(const key of Array.isArray(keys)?keys:[keys])this.objects.delete(key);}
}
