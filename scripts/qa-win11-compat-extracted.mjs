import { _electron as electron, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, cp } from 'node:fs/promises';
import path from 'node:path';
const out=path.dirname(process.cwd());
const old=path.join(out,'origin-1.0.15','NEXO.exe'), candidate=path.join(out,'extracted-1.0.17','NEXO.exe');
const profile=await mkdtemp(path.join(out,'upgrade-app-fixture-'));
const snap=path.join(profile,'pre-upgrade');
const dbPath=folder=>path.join(folder,'NEXO','nexo.sqlite');
let app,page;
const rows=[];
async function open(executablePath,folder){
  await mkdir(folder,{recursive:true});
  app=await electron.launch({executablePath,args:[`--user-data-dir=${path.join(folder,'chromium')}`],timeout:25000,env:{...process.env,LOCALAPPDATA:folder,APPDATA:folder,TEMP:folder,TMP:folder,NEXO_TEST_HIDE_WINDOW:'1'}});
  await app.context().setOffline(true);page=await app.firstWindow({timeout:25000});page.on('pageerror',e=>rows.push(e.message));
}
async function close(){await app.close();app=undefined}
const A='adega-jg', call=(m,...a)=>page.evaluate(({m,a})=>window.nexoLocal[m](...a),{m,a});
async function login(){
 const form=page.getByRole('form',{name:'Acesso local'});
 await form.getByLabel('Usuário',{exact:true}).selectOption({label:'Responsável da bancada'});
 await form.getByRole('button',{name:'Entrar',exact:true}).click();
 await expect(page.getByRole('navigation',{name:'Navegação principal'})).toBeVisible();
}
const version=()=>app.evaluate(({app})=>app.getVersion());
function check(folder) {
 const d=new DatabaseSync(dbPath(folder),{readOnly:true});try {
  assert.equal(d.prepare('pragma integrity_check').get().integrity_check,'ok');
  assert.equal(d.prepare('pragma user_version').get().user_version,12);
  assert.deepEqual(d.prepare('pragma foreign_key_check').all(),[]);
  return [d.prepare('select count(*) n from local_sales').get().n,d.prepare('select count(*) n from local_products').get().n];
 } finally {d.close()}
}
const active=path.join(profile,'active');
try {
 await open(old,active);assert.equal(await version(),'1.0.15');
 await page.getByLabel('Nome do responsável',{exact:true}).fill('Responsável da bancada');
 await page.getByLabel('Nome da loja',{exact:true}).fill('Loja fictícia de compatibilidade');
 await page.getByRole('button',{name:'Começar',exact:true}).click();await login();
 const product=await call('createProduct',A,{name:'Produto de verificação',internalCode:'VERSAO-1',unit:'UNIT',costCents:100,priceCents:250});
 const supplier=await call('createPerson',A,'supplier',{name:'Fornecedor fictício'});
 await call('receivePurchase',A,crypto.randomUUID(),{supplierId:supplier.id,items:[{productId:product.id,quantity:'5',unitCostCents:100}]});
 await call('openCash',A,crypto.randomUUID(),{openingCents:1000});
 await call('confirmSale',A,crypto.randomUUID(),{items:[{productId:product.id,quantity:'1'}],paymentMethod:'PIX'});
 await call('guardConfigure',{enabled:true,all:false,actions:['backup'],pin:'0123',confirmation:'0123'});
 await close();assert.deepEqual(check(active),[1,1]);await mkdir(snap,{recursive:true});await cp(path.join(active,'NEXO'),path.join(snap,'NEXO'),{recursive:true});
 console.log('PASS Origem pública 1.0.15 extraída: venda, produto, caixa e Guard gravados; snapshot fictício íntegro.');
 await open(candidate,active);assert.equal(await version(),'1.0.17');await login();
 assert.equal((await call('salesHistory',A,{})).total,1);
 assert.equal((await call('activeCash',A)).balance_cents,1000n);
 assert((await call('products',A)).some(x=>x.internal_code==='VERSAO-1'));
 const g=await call('guardStatus');assert.equal(g.enabled,true);assert.deepEqual(g.actions,['backup']);
 await expect(page.getByRole('heading',{name:'Resumo da operação'})).toBeVisible();
 await close();assert.deepEqual(check(active),[1,1]);
 console.log('PASS A carga 1.0.17 reaproveitou a base fictícia da 1.0.15 e preservou venda, produto, caixa e Guard.');
 const restored=path.join(profile,'restored');await mkdir(restored);await cp(path.join(snap,'NEXO'),path.join(restored,'NEXO'),{recursive:true});
 await open(old,restored);assert.equal(await version(),'1.0.15');await login();
 assert.equal((await call('salesHistory',A,{})).total,1);
 assert.equal((await call('guardStatus')).enabled,true);
 await close();assert.deepEqual(check(restored),[1,1]);assert.deepEqual(rows,[]);
 console.log('PASS Volta simulada: 1.0.15 reabriu cópia pré-troca íntegra em outro perfil fictício. Nenhum NSIS foi executado.');
} finally {if(app)await close()}
