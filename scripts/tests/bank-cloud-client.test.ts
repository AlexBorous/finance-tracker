/** Exercises native workerd fetch outside Next's render-time fetch wrapper. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {generateKeyPairSync} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions,Response as RuntimeResponse} from 'miniflare';
const key=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}}).privateKey;
const client=ts.transpileModule(fs.readFileSync('lib/enablebanking.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const calls:string[]=[];
const mf=new Miniflare(convertV4MiniflareOptions({
 compatibilityDate:'2026-11-12',compatibilityFlags:['nodejs_compat'],bindings:{TEST_KEY:key},modules:[
 {type:'ESModule',path:'bank-runtime-entry.js',contents:`import {EnableBanking} from './bank-client.js';export default {async fetch(request,env){try{const api=new EnableBanking('runtime-test',env.TEST_KEY);const app=await api.application();const banks=await api.listBanks('GR');const pages=[];for await(const page of api.transactions('account','2026-11-01'))pages.push(page);const balances=await api.balances('account');return Response.json({environment:app.environment,banks:banks.aspsps.length,pages:pages.length,balances:balances.balances.length});}catch(e){return Response.json({error:e.message},{status:500});}}};`},
 {type:'ESModule',path:'bank-client.js',contents:client}],
 outboundService:async request=>{
  const url=new URL(request.url);assert.equal(url.hostname,'api.enablebanking.com');assert.match(request.headers.get('authorization')??'',/^Bearer ey/);calls.push(url.pathname);
  const value=url.pathname==='/application'?{environment:'PRODUCTION',redirect_urls:['https://finance.test/connect/callback']}:url.pathname==='/aspsps'?{aspsps:[{name:'Test bank',country:'GR'}]}:url.pathname.endsWith('/transactions')?{transactions:[],continuation_key:null}:url.pathname.endsWith('/balances')?{balances:[]}:null;
  assert.ok(value);return new RuntimeResponse(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
 }
}));
try{const response=await mf.dispatchFetch('https://finance.test/');const body=await response.json();assert.equal(response.status,200,JSON.stringify(body));assert.deepEqual(body,{environment:'PRODUCTION',banks:1,pages:1,balances:0});assert.equal(calls.length,4);console.log('Cloud bank client: native fetch receiver, signed provider requests, bank list, transactions and balances: ok');}finally{await mf.dispose();}
