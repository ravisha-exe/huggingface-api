import {ApiError,createClient,handleName,kindName,pagination,KINDS} from './api.js';
import {home,dashboard,repoView,errorPage,docs,healthPage} from './web.js';
import {stylesheet} from './style.js';
const PLEASE='Something went wrong. Try again in a moment.';
const HTML_HEADERS={'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; style-src 'self' 'unsafe-inline'; img-src https://huggingface.co https://cdn-avatars.huggingface.co; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; script-src 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer','permissions-policy':'camera=(), microphone=(), geolocation=()'};
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','access-control-allow-origin':'*','access-control-expose-headers':'Retry-After','x-content-type-options':'nosniff'};
const json=(obj,status=200,headers={})=>new Response(JSON.stringify(obj),{status,headers:{...JSON_HEADERS,...headers}});
const html=(body,status=200,headers={})=>new Response(body,{status,headers:{...HTML_HEADERS,...headers}});
const redir=(x)=>new Response(null,{status:303,headers:{location:x,'cache-control':'no-store'}});
const safeDecode=s=>{try{return decodeURIComponent(s)}catch{throw new ApiError(400,'Invalid URL encoding.')}};
const error=e=>e instanceof ApiError?e:new ApiError(500,PLEASE);
const publicHealth={status:'ok',service:'hub-atlas',upstream:'Hugging Face Hub public API',scope:'gateway health only'};
function profileRoute(name,p={}){return '/?'+new URLSearchParams({user:name,...p}).toString()}
function parseRepo(path){const m=path.match(/^\/repo\/(models|datasets|spaces)\/([^/]+)\/([^/]+)\/?$/);return m?m.slice(1).map(safeDecode):null}
async function limit(env,request){
  if(!env.API_RATE_LIMIT)return;
  const ip=request.headers.get('CF-Connecting-IP')||'local';
  try{const r=await env.API_RATE_LIMIT.limit({key:ip});if(!r.success)throw new ApiError(429,'Too many lookups. Please wait a minute before trying again.',60)}catch(e){if(e instanceof ApiError)throw e;throw new ApiError(503,'Rate checking is temporarily unavailable. Please retry.')}
}
function responseError(e,asHtml,username){const x=error(e);const headers=x.retryAfter?{'retry-after':String(x.retryAfter)}:{};return asHtml?html(errorPage(x,username),x.status,headers):json({error:{status:x.status,message:x.message}},x.status,headers)}
function openapi(){const obj={openapi:'3.0.3',info:{title:'Hub Atlas public API',version:'1.0.0',description:'Public read-only metadata; no credential forwarding.'},servers:[{url:'/api/v1'}],paths:{}};for(const path of ['/health','/users/{username}','/users/{username}/models','/users/{username}/datasets','/users/{username}/spaces','/repos/{kind}/{owner}/{repo}']){let params=[...path.matchAll(/\{([^}]+)\}/g)].map(x=>({name:x[1],in:'path',required:true,schema:{type:'string'}}));if(KINDS.some(k=>path.endsWith('/'+k)))params.push({name:'limit',in:'query',schema:{type:'integer',minimum:1,maximum:50}},{name:'sort',in:'query',schema:{type:'string'}},{name:'cursor',in:'query',schema:{type:'string'}});obj.paths[path]={get:{parameters:params,responses:{200:{description:'Public data'},400:{description:'Invalid input'},404:{description:'Not found'},429:{description:'Rate limit'},502:{description:'Upstream error'},504:{description:'Timeout'}}}}}return obj}
export function createHandler({fetcher=fetch,cache=null}={}){
  return async (request,env={},ctx={})=>{
    const url=new URL(request.url),path=url.pathname,api=path.startsWith('/api/'),wantHtml=(!api||request.headers.get('accept')?.includes('text/html'))&&url.searchParams.get('format')!=='json';
    const username=url.searchParams.get('user')||'';
    try{
      if(request.method==='OPTIONS'&&api)return new Response(null,{status:204,headers:{...JSON_HEADERS,'access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'Accept, Content-Type'}});
      if(request.method!=='GET')throw new ApiError(405,'This is a read-only gateway. Use GET requests.');
      if(path==='/style.css')return new Response(stylesheet,{headers:{'content-type':'text/css; charset=utf-8','cache-control':'public, max-age=300','x-content-type-options':'nosniff'}});
      if(path==='/favicon.svg')return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#182b36"/><path d="M18 18h7v30h-7zm11 13h7v17h-7zm11-19h7v36h-7z" fill="#f2ba42"/></svg>',{headers:{'content-type':'image/svg+xml','cache-control':'public, max-age=86400'}});
      if(path==='/robots.txt')return new Response('User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /repo/\nDisallow: /*?user=\nSitemap: https://huggingfaceapi.devhubx.workers.dev/sitemap.xml\n',{headers:{'content-type':'text/plain'}});
      if(path==='/sitemap.xml')return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://huggingfaceapi.devhubx.workers.dev/</loc></url><url><loc>https://huggingfaceapi.devhubx.workers.dev/docs</loc></url></urlset>',{headers:{'content-type':'application/xml'}});
      if(path==='/docs'||path==='/docs/')return html(docs());
      if(path==='/health'||path==='/api/v1/health')return wantHtml?html(healthPage()):json(publicHealth);
      if(path==='/api/v1/openapi.json')return wantHtml?redir('/docs'):json(openapi());
      const client=createClient({fetcher,cache:cache??globalThis.caches?.default,waitUntil:p=>ctx.waitUntil?.(p)});
      if(path==='/'||path==='/dashboard'||path==='/dashboard/'){
        if(!url.searchParams.has('user'))return html(home());
        const name=handleName(username);
        if(url.searchParams.getAll('user').length!==1)throw new ApiError(400,'Enter one username.');
        const type=url.searchParams.get('type')||'overview';
        if(type!=='overview')kindName(type);
        const opts=type==='overview'?null:pagination(type,url.searchParams);
        await limit(env,request);
        const profile=await client.profile(name);
        const canon=profile.data.username;
        const keys=type==='overview'?KINDS:[type];
        const result=Object.fromEntries(await Promise.all(keys.map(async kind=>{
          try{return [kind,await client.list(canon,kind,type==='overview'?{limit:5,sort:'recent'}:opts)]}
          catch(e){return [kind,{error:error(e)}]}
        })));
        return html(dashboard(profile,result,{kind:type,sort:opts?.sort||'recent',cursor:opts?.cursor||null,limit:opts?.limit||12}));
      }
      const detail=parseRepo(path);
      if(detail){await limit(env,request);return html(repoView(await client.repo(...detail)))}
      const userMatch=path.match(/^\/api\/v1\/users\/([^/]+)(?:\/(models|datasets|spaces))?\/?$/);
      if(userMatch){
        const name=handleName(safeDecode(userMatch[1])),kind=userMatch[2];let opts=null;
        if(kind)opts=pagination(kind,url.searchParams);
        if(wantHtml)return redir(profileRoute(name,kind?{type:kind,sort:opts.sort,...(opts.cursor?{cursor:opts.cursor}:{}),limit:opts.limit}:{}));
        await limit(env,request);
        if(kind){const profile=await client.profile(name);return json(await client.list(profile.data.username,kind,opts))}
        return json(await client.profile(name));
      }
      const repoMatch=path.match(/^\/api\/v1\/repos\/(models|datasets|spaces)\/([^/]+)\/([^/]+)\/?$/);
      if(repoMatch){const parts=repoMatch.slice(1).map(safeDecode);if(wantHtml)return redir('/repo/'+parts.map(encodeURIComponent).join('/'));await limit(env,request);return json(await client.repo(...parts))}
      throw new ApiError(404,'This page or endpoint does not exist.');
    }catch(e){if(!(e instanceof ApiError))console.error(JSON.stringify({event:'unexpected_error',path:path.startsWith('/api/')?'api':'web'}));return responseError(e,wantHtml,username)}
  }
}
export default {fetch:createHandler()};
