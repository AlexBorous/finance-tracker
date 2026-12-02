import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash,randomBytes,generateKeyPairSync } from 'node:crypto';
import { Miniflare, convertV4MiniflareOptions, Response as RuntimeResponse, FormData as RuntimeFormData } from 'miniflare';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

const output = path.resolve('.cloudflare/output/v0/workers/default');
const {privateKey,publicKey} = await generateKeyPair('RS256');
const jwks = {keys:[{...await exportJWK(publicKey),kid:'runtime',alg:'RS256'}]};
async function accessToken(email = 'owner@example.com') {
  return new SignJWT({email,type:'app'}).setProtectedHeader({alg:'RS256',kid:'runtime'})
    .setIssuer('https://finance-test.cloudflareaccess.com').setAudience('test').setSubject('runtime-owner')
    .setIssuedAt().setExpirationTime('5m').sign(privateKey);
}
const bankKey=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}}).privateKey;
const bankCalls:string[]=[];
// What `pnpm deploy:cloud` sends as the CLIENTS_CONFIG secret: the example clients plus one more.
const deployedClients = [...JSON.parse(fs.readFileSync('config/clients.example.json','utf8')), {id:'deployed-client',name:'Deployed Client ΙΚΕ',afm:'987654321',line_description:'Deployed services',monthly_net:500}];
const mf = new Miniflare(convertV4MiniflareOptions({
  name:'private-finance',
  modules: ['index.js', ...fs.readdirSync(path.join(output,'bundle'),{recursive:true}).filter((file): file is string => typeof file === 'string' && file.endsWith('.js') && file !== 'index.js')].map(file => ({type:'ESModule' as const, path:path.join(output,'bundle',file)})),
  modulesRoot:path.join(output,'bundle'),
  modulesRules:[{type:'ESModule',include:['**/*.js']}],
  compatibilityDate:'2026-11-12', compatibilityFlags:['nodejs_compat'],
  r2Buckets:['FINANCE_FILES'],
  durableObjects:{WORKSPACE:{className:'FinanceWorkspace', useSQLite:true}},
  bindings:{ENABLEBANKING_APP_ID:'runtime-test',ENABLEBANKING_PRIVATE_KEY:bankKey,FINANCE_HOSTING:'cloudflare',ACCESS_ISSUER:'https://finance-test.cloudflareaccess.com',ACCESS_AUDIENCE:'test',OWNER_EMAIL:'owner@example.com',CLIENTS_CONFIG:JSON.stringify(deployedClients)},
  outboundService: async request => {
    const url=new URL(request.url);
    if(url.hostname==='api.enablebanking.com'){
      bankCalls.push(url.pathname);
      assert.ok(request.headers.get('authorization')?.startsWith('Bearer ey'));
      if(url.pathname==='/application')return new RuntimeResponse(JSON.stringify({environment:'PRODUCTION',active:true,redirect_urls:['https://finance.test/connect/callback']}),{headers:{'Content-Type':'application/json'}});
      if(url.pathname==='/aspsps')return new RuntimeResponse(JSON.stringify({aspsps:url.searchParams.get('country')==='GR'?[{name:'Eurobank',country:'GR',psu_types:['personal','business']}]:[]}),{headers:{'Content-Type':'application/json'}});
      throw new Error('Unexpected bank request: '+url.pathname);
    }
    assert.equal(url.pathname,'/cdn-cgi/access/certs');
    return new RuntimeResponse(JSON.stringify(jwks),{headers:{'Content-Type':'application/json'}});
  },
  assets:{directory:path.join(output,'assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true}},
}));
try {
  const denied = await mf.dispatchFetch('https://finance.test/api/mobile/dashboard');
  assert.equal(denied.status,401);
  assert.equal(denied.headers.get('cache-control'),'private, no-store');
  const forged = await mf.dispatchFetch('https://finance.test/', {headers:{'Cf-Access-Jwt-Assertion':'forged.jwt.token'}});
  assert.equal(forged.status,401);
  const namespace = await mf.getDurableObjectNamespace('WORKSPACE');
  const stub = namespace.get(namespace.idFromName('owner@example.com'));
  const config = Object.fromEntries(['settings','accounts','clients'].map(name => [name,JSON.parse(fs.readFileSync(`config/${name}.example.json`,'utf8'))]));
  const payload = process.env.CLOUD_MIGRATION_PAYLOAD ? fs.readFileSync(process.env.CLOUD_MIGRATION_PAYLOAD,'utf8') : JSON.stringify({tables:[],config:{...config,'rules.local':[]}});
  const fixture = JSON.parse(payload);
  const mobileToken = randomBytes(32).toString('hex');
  fixture.tables = fixture.tables.filter((table: {name:string}) => table.name !== 'mobile_devices');
  fixture.tables.push({name:'mobile_devices',columns:['id','name','token_hash'],rows:[['parity-test','Parity test',createHash('sha256').update(mobileToken).digest('hex')]]});
  const sortCols = ['id','account_id','date','description','amount_cents','scope','category','needs_review','source','source_hash','rule_id'];
  const sortRows = [[900001,'eurobank-personal','2026-11-02','SORTTEST UNSORTED',-1250,'unknown',null,1,'test','sort-a',null],[900002,'eurobank-personal','2026-11-02','SORTTEST MINE',-990,'personal','groceries',0,'test','sort-b',null],
    [900003,'eurobank-personal','2026-11-03','RIDELY SORTTEST trip',-850,'personal','transport',1,'test','sort-c','transport'],[900004,'eurobank-personal','2026-11-04','RIDELY SORTTEST trip',-640,'personal','transport',1,'test','sort-d','transport']];
  const txTable = fixture.tables.find((table: {name:string}) => table.name === 'transactions');
  if (txTable) txTable.rows.push(...sortRows.map(row => txTable.columns.map((c: string) => row[sortCols.indexOf(c)] ?? null)));
  else {
    const account = config.accounts.find((a: {id:string}) => a.id === 'eurobank-personal');
    fixture.tables.push({name:'accounts',columns:['id','name','institution','scope','currency'],rows:[[account.id,account.name,account.institution,account.scope,account.currency]]});
    fixture.tables.push({name:'transactions',columns:sortCols,rows:sortRows});
  }
  const migrated = await stub.fetch('https://finance.test/__migration', {method:'POST',body:JSON.stringify(fixture)});
  assert.equal(migrated.status,200,await migrated.text());
  for (const route of ['/','/transactions','/invoices','/audit','/budget','/aade','/alerts','/connect','/search','/search?q=cafe','/import','/mobile','/planning','/receipts','/recovery','/settings']) {
    const response = await stub.fetch(`https://finance.test${route}`);
    const body = await response.text();
    assert.equal(response.status,200,`${route}: render failed`);
    assert.ok(!body.includes('Finance database accessed outside'),route);
    // A render error still answers 200 with the error page, so check the body too.
    assert.ok(!body.includes('This page could not load'),`${route}: render error`);
    if(route==='/connect'){
      assert.ok(!body.includes('Illegal invocation'),'Bank client must call fetch with the correct receiver in workerd.');
      assert.ok(body.replace(/<!--[\s\S]*?-->/g,'').includes('Eurobank (GR)'),'Bank selection must contain the provider response. '+JSON.stringify({calls:bankCalls,error:body.match(/load the bank list:[\s\S]{0,300}/)?.[0]}));
      assert.ok(bankCalls.includes('/application')&&bankCalls.includes('/aspsps'),'Runtime must make real subrequests to the mocked provider.');
    }
    console.log(`Cloud SQLite render ${route}: ok`);
  }
  const jwt = await accessToken();
  const deployedCount = Number((await (await stub.fetch('https://finance.test/invoices')).text()).match(/Prepare drafts for (?:<!-- -->)?(\d+)/)?.[1]);
  assert.equal(deployedCount, deployedClients.length, 'The deployed clients list must be applied without any upload.');
  console.log('Cloud applies the deployed clients list on its own: ok');
  const authenticated = await mf.dispatchFetch('https://finance.test/', {headers:{'Cf-Access-Jwt-Assertion':jwt}});
  assert.equal(authenticated.status,200);
  await authenticated.text();
  const cssFile = fs.readdirSync(path.join(output,'assets/_next/static/css')).find(name => name.endsWith('.css'));
  const stylesheet = await mf.dispatchFetch(`https://finance.test/_next/static/css/${cssFile}`,{headers:{'Cf-Access-Jwt-Assertion':jwt}});
  assert.equal(stylesheet.status,200);
  assert.ok(stylesheet.headers.get('content-type')?.includes('text/css'));
  await stylesheet.text();
  const auditPage = await mf.dispatchFetch('https://finance.test/audit',{headers:{'Cf-Access-Jwt-Assertion':jwt}});
  const auditHtml = await auditPage.text();
  const addForm = auditHtml.match(/<section id="add-question">[\s\S]*?<form[^>]*>([\s\S]*?)<\/form>/)?.[1];
  assert.ok(addForm,'Audit form must render.');
  const action = addForm.match(/name="(\$ACTION_ID_[^"]+)"/);
  assert.ok(action,'Server action field must render.');
  const form = new RuntimeFormData();
  form.set(action[1],''); form.set('topic','other'); form.set('question','Cloud runtime persistence check'); form.set('context','Disposable test data');
  const saved = await mf.dispatchFetch('https://finance.test/audit',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':jwt,Origin:'https://finance.test',Host:'finance.test'},body:form,redirect:'manual'});
  assert.ok([200,303].includes(saved.status),'Authenticated server action must succeed.');
  await saved.text();
  const afterSave = await mf.dispatchFetch('https://finance.test/audit',{headers:{'Cf-Access-Jwt-Assertion':jwt}});
  assert.ok((await afterSave.text()).includes('Cloud runtime persistence check'),'Server action must persist the question in durable SQLite.');
  console.log('Cloud server action persists a new accountant question: ok');
  const auditBefore = await (await mf.dispatchFetch('https://finance.test/audit',{headers:{'Cf-Access-Jwt-Assertion':jwt}})).text();
  const discardForm = auditBefore.match(/Cloud runtime persistence check[\s\S]*?$/)?.[0] && auditBefore.match(/<form[^>]*class="discard-form"[^>]*>([\s\S]*?)<\/form>/g)?.at(-1);
  assert.ok(discardForm,'Open questions must offer Discard.');
  const discard = new RuntimeFormData();
  for (const input of discardForm!.matchAll(/<input[^>]*>/g)) { const name=input[0].match(/name="([^"]*)"/)?.[1]; if(name) discard.set(name,input[0].match(/value="([^"]*)"/)?.[1]??''); }
  await (await mf.dispatchFetch('https://finance.test/audit',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':jwt,Origin:'https://finance.test',Host:'finance.test'},body:discard,redirect:'manual'})).text();
  const auditAfter = await (await mf.dispatchFetch('https://finance.test/audit',{headers:{'Cf-Access-Jwt-Assertion':jwt}})).text();
  const message = auditAfter.match(/<textarea[^>]*id="accountant-message-text"[^>]*>([\s\S]*?)<\/textarea>/)?.[1] ?? '';
  assert.ok(!message.includes('Cloud runtime persistence check'),'A discarded question must leave the message to copy.');
  assert.match(auditAfter,/Discarded questions · (?:<!-- -->)?1/,'A discarded question must be listed for restoring.');
  console.log('Cloud accountant questions can be discarded and restored: ok');
  const reviewHtml = await (await mf.dispatchFetch('https://finance.test/transactions?review=1',{headers:{'Cf-Access-Jwt-Assertion':jwt}})).text();
  const sortAction = reviewHtml.match(/id="import-sorting"[\s\S]*?<form[^>]*>([\s\S]*?)<\/form>/)?.[1]?.match(/name="(\$ACTION_ID_[^"]+)"/);
  assert.ok(sortAction,'Import sorting form must render.');
  const uploadSorting = async (entries: unknown) => {
    const body = new RuntimeFormData();
    body.set(sortAction[1],'');
    body.set('file',new File([JSON.stringify(entries)],'sorted.json',{type:'application/json'}));
    const res = await mf.dispatchFetch('https://finance.test/transactions?review=1',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':jwt,Origin:'https://finance.test',Host:'finance.test'},body,redirect:'manual'});
    assert.ok([200,303].includes(res.status),'Sorting import must succeed.');
    const html = await res.text();
    return decodeURIComponent(res.headers.get('location') ?? html);
  };
  const sortRow = async (id: number) => {
    const res = await mf.dispatchFetch('https://finance.test/api/mobile/transactions?q=SORTTEST',{headers:{Authorization:`Bearer ${mobileToken}`}});
    return ((await res.json()) as {transactions:{id:number;category:string|null;needs_review:number;note:string|null}[]}).transactions.find(t => t.id === id)!;
  };
  assert.match(await uploadSorting([{id:900001,category:'not-a-category'}]),/sortError=.*unknown category/);
  assert.equal((await sortRow(900001)).category,null,'An invalid sorting file must change nothing.');
  assert.match(await uploadSorting([{id:900001,category:'dining',review:true},{id:900002,category:'dining'}]),/sorted=1&sortedSkipped=1/);
  const sorted = await sortRow(900001), mine = await sortRow(900002);
  assert.deepEqual([sorted.category,sorted.needs_review,sorted.note],['dining',1,'Sorted by Claude (best guess, change it if wrong)']);
  assert.equal(mine.category,'groceries','A transaction you already sorted must keep its category.');
  console.log('Cloud sorting import validates, fills only uncategorised rows: ok');
  const reviewPage = await (await mf.dispatchFetch('https://finance.test/transactions?review=1',{headers:{'Cf-Access-Jwt-Assertion':jwt}})).text();
  const batchForm = reviewPage.match(/<form[^>]*class="batch-row"[^>]*>([\s\S]*?)<\/form>/)?.[1];
  assert.ok(reviewPage.match(/class="batch-text"><b>[^<]*R[Ii][Dd][Ee][Ll][Yy]/),'A repeat shop sorted by a rule must be offered for confirming in one go.');
  const batch = new RuntimeFormData();
  for (const input of batchForm!.matchAll(/<input[^>]*>/g)) { const name=input[0].match(/name="([^"]*)"/)?.[1]; if(name) batch.set(name,input[0].match(/value="([^"]*)"/)?.[1]??''); }
  await (await mf.dispatchFetch('https://finance.test/transactions?review=1',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':jwt,Origin:'https://finance.test',Host:'finance.test'},body:batch,redirect:'manual'})).text();
  assert.deepEqual([(await sortRow(900003)).needs_review,(await sortRow(900004)).needs_review],[0,0],'Confirm all must confirm every payment of that shop.');
  assert.equal((await sortRow(900002)).category,'groceries','Confirm all must not touch other shops.');
  console.log('Cloud review queue confirms a repeat shop in one go: ok');
  const postForm = async (page: string, formMarker: RegExp, fields: Record<string,string|File>) => {
    const html = await (await mf.dispatchFetch(`https://finance.test${page}`,{headers:{'Cf-Access-Jwt-Assertion':jwt}})).text();
    const formHtml = html.match(formMarker)?.[0];
    const actionId = formHtml?.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
    assert.ok(actionId,`${page} form must render.`);
    const body = new RuntimeFormData();
    body.set(actionId,'');
    for (const [k,v] of Object.entries(fields)) body.set(k,v);
    const res = await mf.dispatchFetch(`https://finance.test${page}`,{method:'POST',headers:{'Cf-Access-Jwt-Assertion':jwt,Origin:'https://finance.test',Host:'finance.test'},body,redirect:'manual'});
    const text = await res.text();
    return decodeURIComponent(res.headers.get('location') ?? text);
  };
  const csv = 'Date,Description,Amount\n2026-11-03,CSVTEST BAKERY,-4.20\n';
  assert.match(await postForm('/import',/<form id="upload-statement"[\s\S]*?<\/form>/,{account:'eurobank-personal',file:new File([csv],'statement.csv',{type:'text/csv'})}),/ok=1.*inserted=1/);
  console.log('Cloud CSV import saves transactions: ok');
  const planForm = /<form[^>]*>(?:(?!<\/form>)[\s\S])*?name="source_note"[\s\S]*?<\/form>/;
  assert.match(await postForm('/aade',planForm,{year:'2026',income:'40000',receipts:'1000',receipts_as_of:'2026-11-30',regime:'standard',source_note:'Runtime test'}),/ok=Year-end/);
  console.log('Cloud tax plan saves: ok');
  const wrongOwner = await mf.dispatchFetch('https://finance.test/', {headers:{'Cf-Access-Jwt-Assertion':await accessToken('other@example.com')}});
  assert.equal(wrongOwner.status,401);
  const csrf = await mf.dispatchFetch('https://finance.test/budget', {method:'POST', headers:{'Cf-Access-Jwt-Assertion':jwt,Origin:'https://attacker.test'}});
  assert.equal(csrf.status,403);
  console.log('Cloud authentication: valid owner accepted, other owner and cross-origin writes rejected: ok');
  const dashboard = await stub.fetch('https://finance.test/api/mobile/dashboard');
  assert.equal(dashboard.status,401);
  const authorisedDashboard = await mf.dispatchFetch('https://finance.test/api/mobile/dashboard',{headers:{Authorization:`Bearer ${mobileToken}`}});
  assert.equal(authorisedDashboard.status,200);
  const cloud = await authorisedDashboard.json() as {tax:Record<string,unknown>;year:number};
  const challenge = createHash('sha256').update('v'.repeat(43)).digest('base64url');
  const authState = randomBytes(32).toString('base64url');
  const authorizeUrl = `https://finance.test/mobile/authorize?challenge=${challenge}&state=${authState}`;
  const grantPage = await mf.dispatchFetch(authorizeUrl,{headers:{'Cf-Access-Jwt-Assertion':jwt}});
  assert.equal(grantPage.status,200);
  const grantHtml = await grantPage.text();
  const grantFormHtml = grantHtml.match(/<form[^>]*>[\s\S]*?name="challenge"[\s\S]*?<\/form>/)?.[0];
  assert.ok(grantFormHtml,'Phone approval form must render.');
  const grant = new RuntimeFormData();
  const unescape = (value:string) => value.replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&#x27;',"'");
  for (const input of grantFormHtml.matchAll(/<input[^>]*>/g)) {
    const name=input[0].match(/name="([^"]*)"/)?.[1],value=input[0].match(/value="([^"]*)"/)?.[1]??'';
    if(name) grant.set(unescape(name),unescape(value));
  }
  grant.set('name','Runtime phone'); grant.set('challenge',challenge); grant.set('state',authState);
  const approved=await mf.dispatchFetch(authorizeUrl,{method:'POST',headers:{'Cf-Access-Jwt-Assertion':jwt,Origin:'https://finance.test'},body:grant});
  assert.equal(approved.status,200);
  const approvedHtml=await approved.text();
  const callbackHref=approvedHtml.match(/href="(com\.localfinance\.tracker:[^"]+)"/)?.[1];
  assert.ok(callbackHref,'Owner approval must return a native callback.');
  const callback=new URL(unescape(callbackHref));
  assert.equal(callback.searchParams.get('state'),authState);
  const tokenRequest={code:callback.searchParams.get('code'),codeVerifier:'v'.repeat(43)};
  const tokenResponse=await mf.dispatchFetch('https://finance.test/api/mobile/token',{method:'POST',headers:{'Content-Type':'application/json','Next-Action':'forged-action'},body:JSON.stringify(tokenRequest)});
  assert.equal(tokenResponse.status,200,'Token API must ignore RSC action headers and verify PKCE directly.');
  const phone=await tokenResponse.json() as {accessToken:string};
  const tx=await mf.dispatchFetch('https://finance.test/api/mobile/transactions',{headers:{Authorization:`Bearer ${phone.accessToken}`}});
  assert.equal(tx.status,200); await tx.text();
  const noAccess=await mf.dispatchFetch('https://finance.test/api/mobile/transactions');assert.equal(noAccess.status,401);
  const nativeHeaders={Authorization:`Bearer ${phone.accessToken}`};
  const planning=await mf.dispatchFetch('https://finance.test/api/mobile/planning',{headers:nativeHeaders});assert.equal(planning.status,200);assert.equal((await planning.json() as {version:number}).version,1);
  const cashSaved=await mf.dispatchFetch('https://finance.test/api/mobile/planning',{method:'POST',headers:{...nativeHeaders,'Content-Type':'application/json'},body:JSON.stringify({kind:'cash',taxReserveCents:null,bufferCents:1000,note:'Runtime test'})});assert.equal(cashSaved.status,200);
  const badFile=await mf.dispatchFetch('https://finance.test/api/mobile/receipts',{method:'POST',headers:nativeHeaders,body:'<script>bad</script>'});assert.equal(badFile.status,415);
  const uploaded=await mf.dispatchFetch('https://finance.test/api/mobile/receipts',{method:'POST',headers:{...nativeHeaders,'X-File-Name':'test.pdf'},body:'%PDF-1.7\nRuntime test receipt'});assert.equal(uploaded.status,201,await uploaded.clone().text());
  const receipt=await uploaded.json() as {receipt:{id:string}};
  const downloaded=await mf.dispatchFetch('https://finance.test/api/mobile/receipts?id='+receipt.receipt.id,{headers:nativeHeaders});assert.equal(downloaded.status,200);assert.equal(await downloaded.text(),'%PDF-1.7\nRuntime test receipt');
  const deniedReceipt=await mf.dispatchFetch('https://finance.test/api/receipts?id='+receipt.receipt.id);assert.equal(deniedReceipt.status,401);
  const backup=await mf.dispatchFetch('https://finance.test/api/workspace/backup',{method:'POST',redirect:'manual',headers:{'Cf-Access-Jwt-Assertion':jwt,Origin:'https://finance.test'}});assert.equal(backup.status,303);assert.ok(backup.headers.get('location')?.includes('created=1'),await backup.text());
  const backupDownload=await mf.dispatchFetch('https://finance.test/api/workspace/backup',{headers:{'Cf-Access-Jwt-Assertion':jwt}});assert.equal(backupDownload.status,200);
  const snapshot=await backupDownload.json() as {tables:{name:string;rows:unknown[][]}[]};assert.equal(snapshot.tables.find(t=>t.name==='receipts')?.rows.length,1);
  const deniedBackup=await mf.dispatchFetch('https://finance.test/api/workspace/backup');assert.equal(deniedBackup.status,401);
  const bucket=await mf.getR2Bucket('FINANCE_FILES');await bucket.put('releases/finance.apk','test APK');
  const deniedApk=await mf.dispatchFetch('https://finance.test/mobile/download');assert.equal(deniedApk.status,401);
  const apk=await mf.dispatchFetch('https://finance.test/mobile/download',{headers:{'Cf-Access-Jwt-Assertion':jwt}});assert.equal(apk.status,200);assert.equal(await apk.text(),'test APK');
  console.log('Native planning, private receipt upload/download, full recovery drill with document copies and protected APK download: ok');
  const revoked=await mf.dispatchFetch('https://finance.test/api/mobile/session',{method:'DELETE',headers:{Authorization:`Bearer ${phone.accessToken}`}});assert.equal(revoked.status,204);
  const stale=await mf.dispatchFetch('https://finance.test/api/mobile/dashboard',{headers:{Authorization:`Bearer ${phone.accessToken}`}});assert.equal(stale.status,401);
  const replay=await mf.dispatchFetch('https://finance.test/api/mobile/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(tokenRequest)});assert.equal(replay.status,401);
  const forgedAction=await mf.dispatchFetch('https://finance.test/api/mobile/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Next-Action':action[1].replace('$ACTION_ID_','')},body:'topic=other&question=forged'});assert.equal(forgedAction.status,415);
  const browserOnly=await mf.dispatchFetch('https://finance.test/mobile/authorize');assert.equal(browserOnly.status,401);
  console.log('Native sign-in: owner approval, PKCE exchange, authenticated API, revocation and replay rejection: ok');
  if (process.env.FINANCE_DB && process.env.CLOUD_MIGRATION_PAYLOAD) {
    const {taxForecast} = await import('../../lib/forecast');
    const {getDb} = await import('../../lib/db');
    try {
      const forecast = taxForecast(cloud.year);
      const expected = {total:forecast.total,incomeAdditional:forecast.income?.additional??null,vatRemaining:forecast.vatRemaining,receiptCharge:forecast.receiptsKnown?forecast.receiptCharge:null,recordedVatDifference:forecast.vat.position,recordedProfit:forecast.recordedProfit,age:forecast.inputs.age,children:forecast.inputs.children};
      assert.ok(JSON.stringify(cloud.tax) === JSON.stringify(expected),'Cloud forecast must match the source snapshot exactly.');
      console.log('Cloud forecast matches the source SQLite snapshot exactly: ok');
    } finally {getDb().close();}
  }
} finally {
  await mf.dispose();
}
