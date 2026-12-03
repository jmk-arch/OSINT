import test from 'node:test';
import assert from 'node:assert/strict';
import configHandler from '../api/config.js';
import searchHandler from '../api/search.js';
import sessionHandler from '../api/session.js';
import healthHandler from '../api/health.js';

const keys=['SEARCH_MODE','OPENSEARCH_URL','OPENSEARCH_INDEX','OPENSEARCH_USERNAME','OPENSEARCH_PASSWORD','OPENSEARCH_API_KEY','APP_PASSWORD','SESSION_SECRET','APP_ORIGIN','VERCEL'];
async function withEnv(values, run){
  const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  for(const key of keys) delete process.env[key];
  Object.assign(process.env,values);
  try{return await run();}finally{for(const key of keys){if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];}}
}
async function call(handler,method='GET',body,headers={}){
  const req={method,headers:{host:'workspace.example','x-forwarded-proto':'https',origin:'https://workspace.example','content-type':'application/json',...headers},body};
  let output='';
  const res={statusCode:200,headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v;},end(value){output=value;}};
  await handler(req,res);
  return {status:res.statusCode,headers:res.headers,body:JSON.parse(output)};
}
const remote={SEARCH_MODE:'opensearch',OPENSEARCH_URL:'https://search.example.com',OPENSEARCH_INDEX:'tracefield',OPENSEARCH_USERNAME:'reader',OPENSEARCH_PASSWORD:'test-provider-password',APP_PASSWORD:'test-workspace-password-123',SESSION_SECRET:'test-session-secret-that-is-over-32-characters'};

test('default API config and health report working demo without disclosing configuration',()=>withEnv({},async()=>{
  const config=await call(configHandler);
  assert.equal(config.status,200);assert.equal(config.body.mode,'demo');assert.equal(config.body.requiresAuth,false);
  assert.match(config.headers['cache-control'],/no-store/);
  assert.equal((await call(healthHandler)).status,200);
  assert.equal(JSON.stringify(config.body).includes('OPENSEARCH'),false);
}));
test('actual demo search route returns matching records and nonoverlapping cursor pages',()=>withEnv({},async()=>{
  const first=await call(searchHandler,'POST',{q:'atlas',pageSize:5});
  assert.equal(first.status,200);assert.equal(first.body.total,12);assert.equal(first.body.items.length,5);
  const next=await call(searchHandler,'POST',{q:'atlas',pageSize:5,cursor:first.body.nextCursor});
  assert.equal(next.status,200);
  assert.equal(first.body.items.some(x=>next.body.items.some(y=>x.id===y.id)),false);
}));
test('API rejects alternate methods, raw DSL, and cross-origin search',()=>withEnv({},async()=>{
  assert.equal((await call(searchHandler,'GET')).status,405);
  assert.equal((await call(searchHandler,'POST',{query:{match_all:{}}})).status,400);
  assert.equal((await call(searchHandler,'POST',{q:''},{origin:'https://foreign.example'})).status,403);
  assert.equal((await call(searchHandler,'POST',{q:''},{origin:undefined})).status,403);
}));
test('incomplete remote configuration fails closed with generic errors',()=>withEnv({SEARCH_MODE:'opensearch'},async()=>{
  const config=await call(configHandler);
  assert.equal(config.body.backendConfigured,false);assert.equal(config.body.requiresAuth,true);
  const response=await call(searchHandler,'POST',{q:''});
  assert.equal(response.status,503);assert.equal(response.body.code,'CONFIGURATION_ERROR');
}));
test('remote search requires login and session routes set and clear secure cookies',()=>withEnv(remote,async()=>{
  assert.equal((await call(searchHandler,'POST',{q:'atlas'})).status,401);
  assert.equal((await call(sessionHandler,'POST',{password:'incorrect'})).status,401);
  const login=await call(sessionHandler,'POST',{password:remote.APP_PASSWORD});
  assert.equal(login.status,200);
  const cookie=login.headers['set-cookie'];
  for(const flag of ['HttpOnly','Secure','SameSite=Strict'])assert.ok(cookie.includes(flag));
  const config=await call(configHandler,'GET',undefined,{cookie:cookie.split(';')[0]});
  assert.equal(config.body.authenticated,true);
  assert.equal(JSON.stringify(config.body).includes(remote.OPENSEARCH_PASSWORD),false);
  const logout=await call(sessionHandler,'DELETE');
  assert.match(logout.headers['set-cookie'],/Max-Age=0/);
}));
test('authenticated remote route translates a mocked provider response and strips unsupported fields',()=>withEnv(remote,async()=>{
  const login=await call(sessionHandler,'POST',{password:remote.APP_PASSWORD});
  const original=globalThis.fetch;
  let requested;
  globalThis.fetch=async(url,options)=>{
    requested={url,body:JSON.parse(options.body),options};
    return new Response(JSON.stringify({hits:{total:{value:1,relation:'eq'},hits:[{_source:{id:'safe-document',title:'A public document',kind:'document',value:'DOC-1',description:'Sample',source:'Test source',observedAt:'2026-12-01T00:00:00Z',tags:[],url:'',related:[],password:'must-be-discarded'},sort:[1,'2026-12-01T00:00:00Z','safe-document']}]},_shards:{failed:0},timed_out:false}),{headers:{'content-type':'application/json'}});
  };
  try{
    const result=await call(searchHandler,'POST',{q:'public'},{cookie:login.headers['set-cookie'].split(';')[0]});
    assert.equal(result.status,200);assert.equal(result.body.items.length,1);assert.equal(result.body.mode,'opensearch');
    assert.equal(JSON.stringify(result.body).includes('must-be-discarded'),false);
    assert.equal(requested.url,'https://search.example.com/tracefield/_search');
    assert.equal(requested.options.redirect,'error');assert.ok(requested.body._source.includes('title'));
  }finally{globalThis.fetch=original;}
}));
