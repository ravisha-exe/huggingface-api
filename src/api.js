export const ORIGIN='https://huggingface.co';
export const KINDS=['models','datasets','spaces'];
const STAT_KEYS={models:'numModels',datasets:'numDatasets',spaces:'numSpaces',followers:'numFollowers',following:'numFollowing',followingOrganizations:'numFollowingOrgs',discussions:'numDiscussions',papers:'numPapers',upvotes:'numUpvotes',likesGiven:'numLikes',kernels:'numKernels',buckets:'numBuckets'};
export class ApiError extends Error {
  constructor(status,message,retryAfter=null){super(message);this.status=status;this.retryAfter=retryAfter;}
}
export function handleName(v){
  if(typeof v!=='string'||! /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(v)||v.includes('--'))throw new ApiError(400,'Enter a valid Hugging Face username (letters, digits, hyphens or underscores).');
  return v;
}
function slug(v){
  if(typeof v!=='string'||! /^[A-Za-z0-9_][A-Za-z0-9._-]{0,95}$/.test(v)||v.includes('..')||v==='.'||v==='..')throw new ApiError(400,'Invalid repository name.');
  return v;
}
export function kindName(v){if(!KINDS.includes(v))throw new ApiError(400,'Choose models, datasets or spaces.');return v;}
const val=(s,max=160)=>typeof s==='string'?s.trim().slice(0,max):null;
const count=s=>Number.isSafeInteger(s)&&s>=0?s:null;
const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT/.test(s)&&Number.isFinite(Date.parse(s))?new Date(s).toISOString():null;
const tags=s=>Array.isArray(s)?s.filter(x=>typeof x==='string').slice(0,35).map(x=>x.slice(0,160)):[];
export function avatar(v){if(typeof v!=='string'||!v)return null;try{let u=new URL(v,ORIGIN);return u.protocol==='https:'&&['huggingface.co','cdn-avatars.huggingface.co'].includes(u.hostname)?u.href:null}catch{return null}}
export function profileURL(name){return ORIGIN+'/'+encodeURIComponent(handleName(name))}
export function repoURL(kind,owner,name){return ORIGIN+(kind==='models'?'':'/'+kindName(kind))+'/'+encodeURIComponent(handleName(owner))+'/'+encodeURIComponent(slug(name))}
export function profileFrom(d,requested){
  if(!d||typeof d!=='object'||typeof d.user!=='string'||d.user.toLowerCase()!==requested.toLowerCase()||d.type!=='user')throw new ApiError(502,'Hugging Face returned an unexpected profile. Please try again.');
  const stats=Object.fromEntries(Object.entries(STAT_KEYS).map(([k,v])=>[k,count(d[v])]));
  const orgs=Array.isArray(d.orgs)?d.orgs.filter(x=>x&&typeof x.name==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(x.name)&&!x.name.includes('--')).slice(0,250).map(x=>({name:x.name,displayName:val(x.fullname)||x.name,url:profileURL(x.name),avatarUrl:avatar(x.avatarUrl)})):[];
  return {username:d.user,name:val(d.fullname)||d.user,bio:val(d.details,1200),avatarUrl:avatar(d.avatarUrl),joinedAt:date(d.createdAt),url:profileURL(d.user),isPro:d.isPro===true,stats,organizations:orgs,organizationsTruncated:Array.isArray(d.orgs)&&d.orgs.length>250};
}
function repoFrom(d,kind,owner,expected=null){
  if(!d||typeof d!=='object'||typeof d.id!=='string'||d.private!==false)return null;
  const parts=d.id.split('/');if(parts.length!==2||parts[0].toLowerCase()!==owner.toLowerCase()||(expected&&parts[1].toLowerCase()!==expected.toLowerCase()))return null;
  let url;try{url=repoURL(kind,parts[0],parts[1])}catch{return null}
  let allTags=tags(d.tags);
  const license=allTags.find(x=>x.startsWith('license:'))?.slice(8)||val(d.cardData?.license);
  const topics=allTags.filter(x=>!x.startsWith('region:')&&!x.startsWith('license:')&&!x.startsWith('arxiv:')).slice(0,12);
  const files=Array.isArray(d.siblings)?d.siblings.map(x=>val(x?.rfilename,220)).filter(Boolean).slice(0,100):null;
  return {id:parts.join('/'),name:parts[1],owner:parts[0],kind,url,downloads:count(d.downloads),likes:count(d.likes),createdAt:date(d.createdAt),updatedAt:date(d.lastModified),task:val(d.pipeline_tag),library:val(d.library_name),sdk:val(d.sdk),license:license||null,tags:topics,gated:d.gated===false?false:typeof d.gated==='string'?val(d.gated):null,description:val(d.description,1200),files,fileCount:Array.isArray(d.siblings)?d.siblings.length:null};
}
export function pagination(kind,query){
  const lim=query.get('limit')??'12';
  if(!/^\d{1,2}$/.test(lim)||+lim<1||+lim>50)throw new ApiError(400,'Page size must be between 1 and 50.');
  const sort=query.get('sort')||'recent';
  const sorts=kind==='spaces'?['recent','likes']:['recent','likes','downloads'];
  if(!sorts.includes(sort))throw new ApiError(400,'This sort option is not available.');
  let cursor=query.get('cursor');
  if(cursor!==null&&(!/^[A-Za-z0-9+/_=-]{1,3000}$/.test(cursor)))throw new ApiError(400,'Invalid page cursor.');
  for(const key of ['limit','sort','cursor'])if(query.getAll(key).length>1)throw new ApiError(400,'A query parameter may appear only once.');
  return {limit:+lim,sort,cursor};
}
const sortMap={recent:'lastModified',likes:'likes',downloads:'downloads'};
function cursorFrom(header,url){
  if(!header)return null;
  const m=header.match(/<([^>]+)>\s*;\s*rel="?next"?/i);if(!m)return null;
  try{
    const next=new URL(m[1],ORIGIN);
    if(next.origin!==ORIGIN||next.pathname!==url.pathname)return null;
    for(const key of ['author','limit','sort','direction'])if(next.searchParams.get(key)!==url.searchParams.get(key))return null;
    const c=next.searchParams.get('cursor');return c&&/^[A-Za-z0-9+/_=-]{1,3000}$/.test(c)?c:null;
  }catch{return null}
}
async function readBounded(response){
  const max=2*1024*1024,declared=Number(response.headers.get('content-length'));if(declared>max)throw new ApiError(502,'Hugging Face returned too much metadata. Try a smaller page.');
  if(!response.body)throw new ApiError(502,'Hugging Face returned an empty response.');
  const reader=response.body.getReader();let total=0;const chunks=[];
  try{while(true){const v=await reader.read();if(v.done)break;total+=v.value.length;if(total>max){await reader.cancel();throw new ApiError(502,'Hugging Face returned too much metadata. Try a smaller page.');}chunks.push(v.value)}}finally{reader.releaseLock()}
  let b=new Uint8Array(total),i=0;for(const chunk of chunks){b.set(chunk,i);i+=chunk.length}
  try{return JSON.parse(new TextDecoder().decode(b))}catch{throw new ApiError(502,'The Hub returned unreadable data. Please try again.')}
}
export function createClient({fetcher=fetch,cache=undefined,waitUntil=()=>{},cacheOrigin='https://huggingfaceapi.devhubx.workers.dev'}={}){
  async function request(url,project){
    const cacheKey=new Request(cacheOrigin+'/_cache/v1/'+encodeURIComponent(url.pathname+url.search));
    if(cache){try{const hit=await cache.match(cacheKey);if(hit)return await hit.json()}catch{}}
    let r;try{r=await fetcher(url.href,{method:'GET',headers:{accept:'application/json','user-agent':'HubAtlas/1.0 (public read-only metadata)'},redirect:'manual',signal:AbortSignal.timeout(6500)})}catch(e){throw new ApiError(e?.name==='TimeoutError'||e?.name==='AbortError'?504:502,'Hugging Face is temporarily unavailable. Please try again.')}
    if(r.status===429){
      const raw=r.headers.get('retry-after');let sec=Number(raw);if(raw===null||!Number.isFinite(sec))sec=60;throw new ApiError(429,'The Hub request limit was reached. Try again in a moment.',Math.max(1,Math.min(3600,Math.ceil(sec))));
    }
    if(r.status===404||r.status===401||r.status===403)throw new ApiError(404,'This public Hugging Face profile or repository was not found, or is not publicly accessible.');
    if(r.status===400)throw new ApiError(400,'Hugging Face rejected this request. Check the username or page cursor.');
    if(!r.ok)throw new ApiError(502,'The Hub returned a temporary error. Please retry.');
    let result;try{result=project(await readBounded(r),r.headers)}catch(e){if(e instanceof ApiError)throw e;throw new ApiError(502,'The Hub returned unexpected public metadata. Please retry.')}
    let value={data:result,fetchedAt:new Date().toISOString(),source:'Hugging Face Hub public API'};
    if(cache){try{waitUntil(cache.put(cacheKey,new Response(JSON.stringify(value),{headers:{'content-type':'application/json','cache-control':'public, max-age=300'}})).catch(()=>{}))}catch{}}
    return value;
  }
  return {
    profile(name){name=handleName(name);return request(new URL('/api/users/'+encodeURIComponent(name)+'/overview',ORIGIN),d=>profileFrom(d,name))},
    list(name,kind,opts){name=handleName(name);kind=kindName(kind);const p=pagination(kind,new URLSearchParams(Object.entries(opts||{}).filter(([,v])=>v!==null&&v!==undefined)));
      const url=new URL('/api/'+kind,ORIGIN);url.searchParams.set('author',name);url.searchParams.set('sort',sortMap[p.sort]);url.searchParams.set('direction','-1');url.searchParams.set('limit',String(p.limit));if(p.cursor)url.searchParams.set('cursor',p.cursor);
      return request(url,(d,h)=>{if(!Array.isArray(d))throw new ApiError(502,'Unexpected repository list.');return {kind,username:name,items:d.map(x=>repoFrom(x,kind,name)).filter(Boolean),limit:p.limit,sort:p.sort,nextCursor:cursorFrom(h.get('link'),url)}})
    },
    repo(kind,name,repo){kind=kindName(kind);name=handleName(name);repo=slug(repo);return request(new URL('/api/'+kind+'/'+encodeURIComponent(name)+'/'+encodeURIComponent(repo),ORIGIN),d=>{let item=repoFrom(d,kind,name,repo);if(!item)throw new ApiError(404,'Repository is not publicly available.');return item})}
  }
}
