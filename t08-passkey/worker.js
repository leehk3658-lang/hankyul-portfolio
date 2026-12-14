import {api} from './auth.js';
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname.startsWith('/api/'))return api(request,env.DB,url.origin);
 const asset=Object.hasOwn(SITE_ASSETS,url.pathname)&&SITE_ASSETS[url.pathname];
 if(!asset||request.method!=='GET')return new Response('찾을 수 없습니다.',{status:404});
 return new Response(asset[1],{headers:{'Content-Type':asset[0]+'; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-cache','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}};
