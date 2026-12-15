// Disposable Windows runner; use only synthetic data. Never run on a workstation.
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict');
const { randomUUID,createHash }=require('node:crypto');
const { DatabaseSync }=require('node:sqlite');
const { spawn,execFileSync }=require('node:child_process');
const { _electron,expect }=require('@playwright/test');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const root=process.env.NEXO_QA_ROOT;
assert(process.env.GITHUB_ACTIONS==='true' && process.platform==='win32');
assert(p.dirname(root).toLowerCase()===p.resolve(process.env.RUNNER_TEMP).toLowerCase() && p.basename(root)==='nexo-1017-interrupt');
const baseline=p.join(root,'1.0.15.exe'), candidate=p.join(root,'1.0.17.exe'), target=p.join(root,'NEXO QA Ação');
const id='NEXO-4E9D6E661A5A923A', oldId='NEXO-FD5CDB9C5524DE58';
const local=p.join(root,'local'), appData=p.join(root,'roaming'), temp=p.join(root,'temp');
const data=p.join(local,'NEXO'), db=p.join(data,'nexo.sqlite'), guard=p.join(data,'guard.json');
const env={...process.env,LOCALAPPDATA:local,APPDATA:appData,TEMP:temp,TMP:temp,NEXO_TEST_HIDE_WINDOW:'1',NODE_OPTIONS:'',NODE_PATH:''};
for(const dir of [local,appData,temp])fs.mkdirSync(dir);
const digest=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
assert.equal(digest(baseline),'3e639ef1506cb5c8dfc5279e8bfea6b4c0525cf7c45c36fc13b920eb3ef52e18');
assert.equal(digest(candidate),'d490fef9c5490ecb6ea8a8dfcdd1de6d5ff30531647059559132987ade2a770d');
const log=(line)=>console.log(new Date().toISOString(),line);
const build=()=>{try{return JSON.parse(fs.readFileSync(p.join(target,'resources/app/dist/build-info.json'))).id}catch{return null}};
assert(!/\s/.test(root),'Executable staging directory must not contain spaces');
// NSIS requires /D last and unquoted, even when the destination contains spaces.
const args=['/S','/currentuser','/D='+target];
function install(file){execFileSync(file,args,{env,windowsHide:true,windowsVerbatimArguments:true,timeout:120000,stdio:'inherit'});}
function testDb(){
 const d=new DatabaseSync(db,{readOnly:true});
 try{assert.equal(d.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.deepEqual(d.prepare('PRAGMA foreign_key_check').all(),[]);assert.equal(d.prepare('PRAGMA user_version').get().user_version,12);assert.equal(d.prepare('SELECT count(*) AS n FROM local_sales').get().n,1);}finally{d.close();}
}
const A='adega-jg', owner='Responsavel QA';
async function appTest(version,seed){
 const app=await _electron.launch({executablePath:p.join(target,'NEXO.exe'),args:['--user-data-dir='+p.join(root,'chromium-'+version)],cwd:root,env,chromiumSandbox:true,timeout:30000});
 try{
  assert.equal(await app.evaluate(({app})=>app.getVersion()),version);
  const page=await app.firstWindow(); page.setDefaultTimeout(15000);
  const errs=[];page.on('pageerror',e=>errs.push(e.message));
  const call=(m,...a)=>page.evaluate(({m,a})=>window.nexoLocal[m](...a),{m,a});
  if(seed){
   await page.getByLabel(/Nome do respons/).fill(owner);
   await page.getByLabel('Nome da loja',{exact:true}).fill('Loja ficticia');
   await page.getByRole('button',{name:/Come.ar/}).click();
  }
  const form=page.getByRole('form',{name:'Acesso local'});
  await form.getByLabel(/Usu/).selectOption({label:owner});
  await form.getByRole('button',{name:'Entrar',exact:true}).click();
  await expect(page.getByRole('navigation',{name:/Navega/})).toBeVisible();
  if(seed){
   const prod=await call('createProduct',A,{name:'Produto ficticio',internalCode:'INTERRUPCAO-QA',unit:'UNIT',costCents:100,priceCents:250});
   const supplier=await call('createPerson',A,'supplier',{name:'Fornecedor ficticio'});
   await call('receivePurchase',A,randomUUID(),{supplierId:supplier.id,items:[{productId:prod.id,quantity:'5',unitCostCents:100}]});
   await call('openCash',A,randomUUID(),{openingCents:1000});
   await call('confirmSale',A,randomUUID(),{items:[{productId:prod.id,quantity:'1'}],paymentMethod:'PIX'});
   await call('guardConfigure',{enabled:true,all:false,actions:['backup'],pin:'0123',confirmation:'0123'});
  }
  assert.equal((await call('salesHistory',A,{})).total,1);
  assert.equal((await call('activeCash',A)).balance_cents,1000n);
  assert((await call('products',A)).some(x=>x.internal_code==='INTERRUPCAO-QA'));
  const status=await call('guardStatus');assert.equal(status.enabled,true);assert.deepEqual(status.actions,['backup']);
  assert.deepEqual(errs,[]);
 }finally{await app.close();}
}
async function main(){
 install(baseline);assert.equal(build(),oldId);await appTest('1.0.15',true);testDb();
 const before=[digest(db),digest(guard)];
 log('PASS 1.0.15 instalada, dados ficticios integros antes da substituicao');
 const installer=spawn(candidate,['--updated',...args],{env,windowsHide:true,windowsVerbatimArguments:true,stdio:'ignore'});
 const done=new Promise((ok,bad)=>{installer.once('error',bad);installer.once('exit',(code,signal)=>ok({code,signal}));});
 const end=Date.now()+60000;let observation;
 try{
   while(Date.now()<end && installer.exitCode===null && installer.signalCode===null){
     const state=build();
     if(state!==oldId){observation=state===id?'manifesto da candidata escrito':'manifesto anterior removido ou em substituicao';break;}
     await wait(8);
   }
   assert(observation,'Nao observei a substituicao em andamento');assert.equal(installer.exitCode,null);
   assert(installer.kill(),'Nao consegui interromper somente o instalador de teste');
   const ended=await done;assert.notEqual(ended.code,0);
   log('PASS interrupcao observada durante troca: '+observation+'; '+JSON.stringify(ended));
 }finally{if(installer.exitCode===null&&installer.signalCode===null)installer.kill();await done;}
 assert.deepEqual([digest(db),digest(guard)],before);
 testDb();log('PASS banco e Guard preservados byte a byte apos interrupcao');
 // Retry via the normal NSIS command; no manual removal of either registry key.
 await wait(1500);install(candidate);assert.equal(build(),id);
 const registry=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',"[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-ItemProperty -LiteralPath 'HKCU:\\Software\\97370372-3c9a-532e-a99b-efa242768c79').InstallLocation"],{windowsHide:true});
 const location=await new Promise((resolve,reject)=>{let s='';registry.stdout.setEncoding('utf8');registry.stdout.on('data',d=>s+=d);registry.once('error',reject);registry.once('close',code=>code===0?resolve(s.trim()):reject(Error('Cannot read test install location')));});
 assert.equal(location.toLowerCase(),target.toLowerCase());
 const uninstaller=execFileSync('reg.exe',['query','HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\97370372-3c9a-532e-a99b-efa242768c79','/v','DisplayVersion'],{encoding:'utf8',windowsHide:true});
 assert.match(uninstaller,/1\.0\.17/);
 await appTest('1.0.17',false);assert.equal(digest(guard),before[1]);testDb();
 log('PASS reinstalacao no mesmo caminho, registro e dados conferidos sem limpeza manual');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
