const { app, BrowserWindow, ipcMain, dialog, shell, screen } = require('electron');
const path = require('node:path');
const { fitWindowToWorkArea } = require('./window-size.cjs');
const {readBuildInfo}=require('./build-info.cjs');
const releasesUrl = 'https://github.com/EduT3/nexo-gestao-comercial/releases';
const { pathToFileURL } = require('node:url');
const { mkdir, readFile, writeFile, rename } = require('node:fs/promises');
const { inspectFile } = require('./file-inspection.cjs');
const { randomUUID } = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');
let excel;
const getExcel = () => excel ??= require('./excel.cjs');
let db;
let reopenDatabase;
let window;
let actor;
let productImportPreview;
let recovering = false;
let booting = true;
let quitting = false;
let readyToQuit = false;
let updates;
let updateReceipt;
let installUpdate = false;
let confirmingUpdate = false;
const pendingOperations = new Set();
const ipcOperation = new AsyncLocalStorage();
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '..');
  if (require('node:fs').existsSync(path.join(process.resourcesPath,'app-update.yml'))) {
    updates = require('./updates.cjs').createUpdates(require('electron-updater').autoUpdater);
  }
  const runtime = relative => import(pathToFileURL(path.join(root, 'dist/local-runtime', relative)).href);
  const { checkLocalHealth } = await runtime('local/health.js');
  const { openLocalDatabase } = await runtime('local/sqlite.js');
  const { authorizeLocalCatalog, listLocalProducts, createLocalProduct, updateLocalProduct, renameLocalStore } = await runtime('local/catalog.js');
  const { prepareLocalDatabase } = await runtime('local/migrations.js');
  const { listNamedUsers, selectNamedUser, createNamedOperator } = await runtime('local/access.js');
  const { createTutorialPreferences } = await runtime('local/tutorial-preferences.js');
  const { initializeLocalOwner } = await runtime('local/onboarding.js');
  const { previewLocalProductImport, commitLocalProductImport, getLocalProductImportTemplateData } = await runtime('local/product-import.js');
  const { createLocalCategory, listLocalCategories } = await runtime('local/categories.js');
  const { createLocalPerson, listLocalPeople } = await runtime('local/people.js');
  const { listLocalPurchaseHistory, getLocalPurchaseDetails } = await runtime('local/purchase-history.js');
  const { listLocalCashHistory, getLocalActiveCash } = await runtime('local/cash-history.js');
  const { receiveLocalPurchase, listLocalPurchases } = await runtime('local/purchases.js');
  const { openLocalCash, closeLocalCash, moveLocalCash, listLocalCash, getLocalCashAvailability } = await runtime('local/cash.js');
  const { listLocalSaleHistory, getLocalSaleDetails } = await runtime('local/sale-history.js');
  const { confirmLocalSale, listLocalSales } = await runtime('local/sales.js');
  const { cancelLocalSale } = await runtime('local/cancellations.js');
  const { getLocalFinanceSummary, getLocalFinanceTotals } = await runtime('local/finance.js');
  const { listLocalPayablesPage, listLocalReceivablesPage } = await runtime('local/financial-accounts.js');
  const { getLocalStartSummary } = await runtime('local/start-summary.js');
  const { getLocalDailyReport } = await runtime('local/reports.js');
  const { getLocalExcelExport } = await runtime('local/exports.js');
  const { payLocalPayable, reverseLocalPayablePayment } = await runtime('local/settlements.js');
  const { createLocalReceivable, receiveLocalReceivable, reverseLocalReceivableReceipt, listLocalReceivables } = await runtime('local/receivables.js');
  const { listLocalStock, listLocalStockHistory } = await runtime('local/stock.js');
  const { discardStagedBackup, installLocalBackup } = await runtime('local/recovery.js');
  if (!process.env.LOCALAPPDATA) throw new Error('A pasta local do Windows não está disponível.');
  const dataFolder = path.join(process.env.LOCALAPPDATA, 'NEXO');
  await mkdir(dataFolder, { recursive: true });
  if (updates) updateReceipt = require('./updates.cjs').createUpdateReceipt(dataFolder);
  const guardStore = require('./guard-store.cjs').createGuardStore(dataFolder);
  const backupMetadata = path.join(dataFolder, 'backup.json');
  let lastBackup;
  try { lastBackup = JSON.parse(await readFile(backupMetadata, 'utf8')).createdAt; }
  catch (error) { if (error.code !== 'ENOENT') console.error('Não foi possível ler a data do backup.'); }
  const startupServices = await runtime('local/startup-recovery.js');
  let startupNotice;
  while (!quitting) {
    try {
      await startupServices.inspectStartupDatabase(path.join(dataFolder, 'nexo.sqlite'));
      reopenDatabase = () => openLocalDatabase(path.join(dataFolder, 'nexo.sqlite'));
      db = reopenDatabase();
      await prepareLocalDatabase(db, path.join(dataFolder, 'nexo.sqlite'), { singleStore: true, validate: file => inspectFile('backup', file) });
      break;
    } catch (error) {
      await db?.close().catch(() => undefined); db = undefined;
      const result = await require('./startup-recovery.cjs').showStartupRecovery({ folder: dataFolder, error, services: startupServices, pendingOperations, guardStore });
      if (result.exit || quitting) return;
      if (result.restored) startupNotice = 'Cópia restaurada. Entre selecionando seu nome. Os arquivos anteriores estão guardados em ' + result.retained;
    }
  }
  if (quitting) return;
  const { createGuardBroker, operations } = require('./guard-broker.cjs');
  const guard = createGuardBroker(guardStore);
  let tutorialPreferences = createTutorialPreferences(db, dataFolder);
  actor = undefined;
  const handle = (channel, action) => ipcMain.handle(channel, async (event, ...args) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
      throw new Error('Origem da operação inválida.');
    }
    if (quitting) throw new Error('O programa está sendo fechado.');
    if (recovering) throw new Error('Aguarde a recuperação dos dados terminar.');
    const name = channel.slice('nexo:'.length);
    const guarded = Object.hasOwn(operations, name)
      && (name !== 'confirm-sale' || Number(args[2]?.discountCents ?? 0) !== 0);
    const actorId = guarded ? requireActor() : undefined;
    const context = {};
    const operation = ipcOperation.run(context,
      () => guarded ? authorizeGuarded(name, args, actorId, action) : Promise.resolve(action(...args)));
    context.pending = operation;
    pendingOperations.add(operation);
    try { return await operation; }
    finally { pendingOperations.delete(operation); }
  });
  let switchingSession = false;
  const changeSession = async action => {
    if (switchingSession) throw new Error('Aguarde a troca de acesso terminar.');
    const previousOperations = [...pendingOperations];
    switchingSession = true;
    guard.invalidate();
    try { await Promise.allSettled(previousOperations); return await action(); } finally { switchingSession = false; }
  };
  async function authorizeGuarded(name, args, actorId, action) {
    return guard.run(name, async () => {
      if (requireActor() !== actorId) throw Error('O operador mudou.');
      return action(...args);
    }, () => checkGuardPermission(name, args, actorId));
  }
  async function checkGuardPermission(name, args, actorId) {
    if (['backup', 'restore', 'update-install', 'data-health'].includes(name)) {
      await requireBackupAdministrator();
    } else if (name === 'create-operator') {
      const companies = args[0]?.companies;
      if (!Array.isArray(companies) || !companies.length || companies.length > 2) {
        throw Error('Selecione as empresas do operador.');
      }
      for (const company of companies) await authorizeLocalCatalog(db, actorId, company, true);
    } else if (name === 'product-import-confirm') {
      const preview = productImportPreview;
      if (!preview || preview.token !== args[0] || preview.userId !== actorId) {
        throw Error('A prévia não está mais disponível.');
      }
      await authorizeLocalCatalog(db, actorId, preview.companyId, true);
    } else {
      await authorizeLocalCatalog(db, actorId, args[0], true);
    }
  }
  handle('nexo:guard-status', async () => {
    await requireBackupAdministrator();
    return { ...await guardStore.status(), operations };
  });
  handle('nexo:guard-configure', async input => {
    await requireBackupAdministrator();
    guard.invalidate();
    return guardStore.configure(input);
  });
  handle('nexo:guard-recover', async input => {
    await requireBackupAdministrator();
    guard.invalidate();
    return guardStore.recover(input);
  });
  handle('nexo:guard-describe', id => { requireActor(); return guard.describe(id); });
  handle('nexo:guard-cancel', id => { requireActor(); guard.cancel(id); });
  handle('nexo:guard-approve', (id, pin) => { requireActor(); return guard.approve(id, pin, () => {
    // Feedback is best effort. A closed window must not change the operation result.
    try { window.webContents.send('nexo:guard-authorized', id); } catch { /* Window closed. */ }
  }); });
  handle('nexo:guard-invalidate', () => guard.invalidate());
  handle('nexo:build-info', () => readBuildInfo(root));
  handle('nexo:open-releases', () => {
    requireActor();
    return shell.openExternal(releasesUrl);
  });
  handle('nexo:update-status', () => updates?.status() ?? {phase:'portable'});
  handle('nexo:update-check', () => { requireActor(); return updates?.check() ?? {phase:'portable'}; });
  handle('nexo:update-download', () => { requireActor(); if(!updates) throw Error('Use o instalador para atualizar.'); return updates.download(); });
  handle('nexo:update-install', async () => {
    await requireBackupAdministrator();
    if (confirmingUpdate || installUpdate) throw Error('Já existe uma instalação de atualização em andamento.');
    confirmingUpdate = true;
    try {
      if(updates?.status().phase!=='ready') throw Error('Baixe a atualização primeiro.');
      const answer=await dialog.showMessageBox(window,{type:'question',title:'Atualizar NEXO',message:'Salvar uma cópia e reiniciar para atualizar?',detail:'Conclua os formulários em andamento antes de continuar.',buttons:['Continuar trabalhando','Atualizar agora'],cancelId:0,defaultId:0});
      if(answer.response!==1) return;
      await db.backup(path.join(dataFolder,'before-update-'+Date.now()+'.sqlite'));
      installUpdate=true;
      setImmediate(()=>app.quit());
    } finally {
      confirmingUpdate = false;
    }
  });
  handle('nexo:status', async () => {
    const users = await listNamedUsers(db);
    const configured = (await db.query('SELECT id FROM local_users LIMIT 1')).length > 0;
    return { configured, authenticated: !!actor,
      legacyStoreSetup: !configured && (await db.query('SELECT id FROM local_companies LIMIT 2')).length > 1,
      users, userId: actor?.id, owner: actor?.name, dataFolder, lastBackup, startupNotice,
      companies: actor ? await db.query('SELECT c.id,c.name,m.role FROM local_companies c JOIN local_memberships m ON m.company_id=c.id WHERE m.user_id=? AND m.active=1', [actor.id]) : [] };
  });
  handle('nexo:configure', (name, storeName) => changeSession(async () => { await initializeLocalOwner(db, name, storeName); return { configured: true }; }));
  handle('nexo:rename-store', (companyId, name) => renameLocalStore(db, requireActor(), companyId, name));
  handle('nexo:login', id => changeSession(async () => {
    if (actor) throw new Error('Saia do acesso atual antes de entrar com outro usuário.');
    actor = await selectNamedUser(db, id); startupNotice = undefined;
  }));
  handle('nexo:logout', () => changeSession(async () => { actor = undefined; productImportPreview = undefined; }));
  const requireActor = () => { if (switchingSession || !actor) throw new Error('Entre com seu usuário antes de continuar.'); return actor.id; };
  const requireTutorialActor = expectedUserId => {
    const userId = requireActor();
    if (userId !== expectedUserId) throw new Error('O usuário mudou. Abra a ajuda novamente.');
    return userId;
  };
  handle('nexo:tutorial-preference', (company, expectedUserId) => tutorialPreferences.read(requireTutorialActor(expectedUserId), company));
  handle('nexo:save-tutorial-preference', (company, expectedUserId, input) => tutorialPreferences.write(requireTutorialActor(expectedUserId), company, input));
  handle('nexo:create-operator', input => createNamedOperator(db, requireActor(), input));
  handle('nexo:excel-export', async companyId => {
    const data=await getLocalExcelExport(db,requireActor(),companyId); const selection=await dialog.showSaveDialog(window,{title:'Exportar relatório Excel',defaultPath:`NEXO-relatorio-${companyId}-${Date.now()}.xlsx`,filters:[{name:'Planilha Excel',extensions:['xlsx']}]});
    if(selection.canceled||!selection.filePath)return {canceled:true}; await getExcel().writeFullExport(selection.filePath,data); return {canceled:false};
  });
  handle('nexo:product-import-template', async companyId => {
    const userId=requireActor(); const data=await getLocalProductImportTemplateData(db,userId,companyId);
    const selection=await dialog.showSaveDialog(window,{title:'Salvar modelo de produtos',defaultPath:`NEXO-modelo-produtos-${companyId}.xlsx`,filters:[{name:'Planilha Excel',extensions:['xlsx']}]});
    if(selection.canceled||!selection.filePath)return {canceled:true}; await getExcel().writeProductTemplate(selection.filePath,data.company,data.categories); return {canceled:false};
  });
  handle('nexo:product-import-preview', async companyId => {
    const userId=requireActor(); await getLocalProductImportTemplateData(db,userId,companyId); const selection=await dialog.showOpenDialog(window,{title:'Selecionar planilha de produtos',properties:['openFile'],filters:[{name:'Planilha Excel',extensions:['xlsx']}]});
    if(selection.canceled||!selection.filePaths[0])return {canceled:true}; const rows=await getExcel().readProductRows(selection.filePaths[0]); const preview=await previewLocalProductImport(db,userId,companyId,rows); const token=randomUUID(); productImportPreview={token,userId,companyId,rows,expected:preview.rows}; return {canceled:false,token,...preview};
  });
  handle('nexo:product-import-confirm', async token => {
    const userId=requireActor(); const current=productImportPreview; if(!current||current.token!==token||current.userId!==userId)throw new Error('A prévia não está mais disponível. Selecione a planilha novamente.');
    try{return await commitLocalProductImport(db,userId,current.companyId,current.rows,current.expected);}finally{productImportPreview=undefined;}
  });
  handle('nexo:products', companyId => listLocalProducts(db, requireActor(), companyId));
  handle('nexo:create-product', (companyId, input) => createLocalProduct(db, requireActor(), companyId, input));
  handle('nexo:categories', companyId => listLocalCategories(db, requireActor(), companyId));
  handle('nexo:create-category', (companyId, input) => createLocalCategory(db, requireActor(), companyId, input));
  handle('nexo:people', (companyId, kind) => listLocalPeople(db, requireActor(), companyId, kind));
  handle('nexo:purchase-details', (company,id) => getLocalPurchaseDetails(db,requireActor(),company,id));
  handle('nexo:purchase-history', (company,input) => listLocalPurchaseHistory(db,requireActor(),company,input));
  handle('nexo:cash-history', (company,input) => listLocalCashHistory(db,requireActor(),company,input));
  handle('nexo:active-cash', (company,page) => getLocalActiveCash(db,requireActor(),company,page));
  handle('nexo:cash-availability', company => getLocalCashAvailability(db, requireActor(), company));
  handle('nexo:cash', companyId => listLocalCash(db, requireActor(), companyId));
  handle('nexo:open-cash', (companyId, key, input) => openLocalCash(db, requireActor(), companyId, key, input));
  handle('nexo:move-cash', (companyId, key, input) => moveLocalCash(db, requireActor(), companyId, key, input));
  handle('nexo:close-cash', (companyId, id, input) => closeLocalCash(db, requireActor(), companyId, id, input));
  handle('nexo:sales-history', (company, input) => listLocalSaleHistory(db, requireActor(), company, input));
  handle('nexo:sale-details', (company, id) => getLocalSaleDetails(db, requireActor(), company, id));
  handle('nexo:sales', companyId => listLocalSales(db, requireActor(), companyId));
  handle('nexo:confirm-sale', (companyId, key, input) => confirmLocalSale(db, requireActor(), companyId, key, input));
  handle('nexo:cancel-sale', async (companyId, id, key, input) => {
    const userId = requireActor();
    const sale = await getLocalSaleDetails(db, userId, companyId, id);
    const saleTotal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(sale.total_cents)/100);
    const result = await dialog.showMessageBox(window, { type: 'warning', buttons: ['Voltar', 'Cancelar venda'], defaultId: 0, cancelId: 0, title: 'Cancelar venda', message: 'Cancelar a venda ' + sale.id + '?', detail: new Date(sale.created_at).toLocaleString('pt-BR') + ' · ' + (sale.customer_name || 'Consumidor sem cadastro') + ' · ' + saleTotal + '\n' + sale.items.map(item => item.product_name).join(', ') + '\nO estoque será devolvido e o valor será estornado. O histórico permanecerá salvo.' });
    if (result.response !== 1) return { canceled: true };
    await cancelLocalSale(db, userId, companyId, id, key, input);
    return { canceled: false };
  });
  handle('nexo:payables-page', (company,input) => listLocalPayablesPage(db,requireActor(),company,input));
  handle('nexo:receivables-page', (company,input) => listLocalReceivablesPage(db,requireActor(),company,input));
  handle('nexo:finance-totals', company => getLocalFinanceTotals(db,requireActor(),company));
  handle('nexo:finance', companyId => getLocalFinanceSummary(db, requireActor(), companyId));
  handle('nexo:start-summary', async company => {
    const actorId = requireActor();
    const policy = await guardStore.status();
    return getLocalStartSummary(db, actorId, company,
      action => !policy.enabled || (!policy.all && !policy.actions.includes(action)));
  });
  handle('nexo:daily-report', (companyId, input) => getLocalDailyReport(db, requireActor(), companyId, input));
  handle('nexo:pay-payable', (companyId, id, key, input) => payLocalPayable(db, requireActor(), companyId, id, key, input));
  handle('nexo:reverse-payable', async (companyId, id, key, input) => {
    const userId = requireActor();
    const result = await dialog.showMessageBox(window, { type: 'warning', buttons: ['Voltar', 'Estornar pagamento'], defaultId: 0, cancelId: 0, title: 'Estornar pagamento', message: 'Confirmar o estorno deste pagamento?', detail: 'A conta ficará em aberto. Pagamento em dinheiro retorna ao caixa atual. O histórico será preservado.' });
    if (result.response !== 1) return { canceled: true };
    await reverseLocalPayablePayment(db, userId, companyId, id, key, input);
    return { canceled: false };
  });
  handle('nexo:receivables', companyId => listLocalReceivables(db, requireActor(), companyId));
  handle('nexo:create-receivable', (companyId, key, input) => createLocalReceivable(db, requireActor(), companyId, key, input));
  handle('nexo:receive-receivable', (companyId, id, key, input) => receiveLocalReceivable(db, requireActor(), companyId, id, key, input));
  handle('nexo:reverse-receivable', async (companyId, id, key, input) => {
    const userId = requireActor();
    const result = await dialog.showMessageBox(window, { type: 'warning', buttons: ['Voltar', 'Estornar recebimento'], defaultId: 0, cancelId: 0, title: 'Estornar recebimento', message: 'Confirmar o estorno deste recebimento?', detail: 'A conta ficará em aberto. Em dinheiro, o valor será retirado do caixa atual. O histórico será preservado.' });
    if (result.response !== 1) return { canceled: true };
    await reverseLocalReceivableReceipt(db, userId, companyId, id, key, input);
    return { canceled: false };
  });
  handle('nexo:stock-history', (company, input) => listLocalStockHistory(db, requireActor(), company, input));
  handle('nexo:stock', companyId => listLocalStock(db, requireActor(), companyId));
  handle('nexo:purchases', companyId => listLocalPurchases(db, requireActor(), companyId));
  handle('nexo:receive-purchase', (companyId, key, input) => receiveLocalPurchase(db, requireActor(), companyId, key, input));
  handle('nexo:create-person', (companyId, kind, input) => createLocalPerson(db, requireActor(), companyId, kind, input));
  handle('nexo:update-product', async (companyId, id, input) => {
    const userId = requireActor();
    if (input?.active === false) {
      const confirmation = await dialog.showMessageBox(window, { type: 'warning', title: 'Inativar produto?',
        message: 'Inativar este produto?', detail: 'O cadastro e o histórico serão preservados.',
        buttons: ['Voltar', 'Inativar'], defaultId: 0, cancelId: 0 });
      if (confirmation.response !== 1) return { canceled: true };
    }
    return updateLocalProduct(db, userId, companyId, id, input);
  });
  const requireBackupAdministrator = async () => {
    const id = requireActor();
    const allowed = await db.query("SELECT u.id FROM local_users u WHERE u.id=? AND u.active=1 AND EXISTS(SELECT 1 FROM local_companies) AND NOT EXISTS(SELECT 1 FROM local_companies company WHERE NOT EXISTS(SELECT 1 FROM local_memberships m WHERE m.user_id=u.id AND m.company_id=company.id AND m.active=1 AND m.role='ADMIN'))", [id]);
    if (!allowed.length) throw new Error('Somente o responsável por toda a instalação pode gerar ou restaurar a cópia completa.');
  };
  handle('nexo:data-health', () => checkLocalHealth(db, requireActor()));
  handle('nexo:backup', async () => {
    await requireBackupAdministrator();
    const selection = await dialog.showSaveDialog(window, { title: 'Guardar cópia de segurança',
      defaultPath: `NEXO-backup-${Date.now()}.sqlite`, filters: [{ name: 'Backup NEXO', extensions: ['sqlite'] }] });
    if (selection.canceled || !selection.filePath) return { canceled: true };
    await db.backup(selection.filePath);
    lastBackup = new Date().toISOString();
    await writeFile(`${backupMetadata}.tmp`, JSON.stringify({ createdAt: lastBackup }), 'utf8');
    await rename(`${backupMetadata}.tmp`, backupMetadata);
    return { canceled: false, createdAt: lastBackup };
  });
  handle('nexo:restore', async () => {
    if (recovering) throw new Error('Aguarde a recuperação dos dados terminar.');
    recovering = true;
    let staged;
    try {
      await requireBackupAdministrator();
      if ([...pendingOperations].some(operation => operation !== ipcOperation.getStore()?.pending)) {
        throw new Error('Conclua as operações abertas antes de restaurar o backup.');
      }
      const selection = await dialog.showOpenDialog(window, { title: 'Selecionar backup NEXO',
        properties: ['openFile'], filters: [{ name: 'Backup NEXO', extensions: ['sqlite'] }] });
      if (selection.canceled || !selection.filePaths[0]) return { canceled: true };
      const activeFile = path.join(dataFolder, 'nexo.sqlite');
      staged = `${activeFile}.restore-${randomUUID()}`;
      await inspectFile('stage-backup', selection.filePaths[0], staged);
      const confirmation = await dialog.showMessageBox(window, { type: 'warning', title: 'Restaurar dados?',
        message: 'Substituir os dados atuais pela cópia selecionada?',
        detail: 'Cadastros posteriores ao backup sairão da base ativa. Uma cópia do estado atual será guardada antes da restauração.',
        buttons: ['Voltar', 'Restaurar dados'], defaultId: 0, cancelId: 0 });
      if (confirmation.response !== 1) return { canceled: true };
      try { await installLocalBackup(db, activeFile, staged); }
      finally {
        // If validation failed before close, retain the connection; if swap failed after close, reopen original.
        try { await db.query('SELECT 1'); }
        catch { db = openLocalDatabase(activeFile); }
      }
      guard.invalidate();
      actor = undefined; productImportPreview = undefined;
      await prepareLocalDatabase(db, activeFile, { validate: file => inspectFile('backup', file) });
      tutorialPreferences = createTutorialPreferences(db, dataFolder);
      startupNotice = 'Dados restaurados. Entre selecionando seu nome. O estado anterior foi guardado na pasta dos dados.';
      return { canceled: false };
    } finally {
      if (staged) await discardStagedBackup(staged);
      recovering = false;
    }
  });
  window = new BrowserWindow({ ...fitWindowToWorkArea({ width: 1200, height: 800, minWidth: 900, minHeight: 650 }, screen.getPrimaryDisplay().workAreaSize), icon: path.join(root, 'dist/client/nexo-icon.png'),
    show: process.env.NEXO_TEST_HIDE_WINDOW !== '1',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: process.env.NEXO_TEST_HIDE_WINDOW !== '1' } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('did-start-navigation', details => { if (details.isMainFrame) guard.invalidate(); });
  window.webContents.on('render-process-gone', () => guard.invalidate());
  window.webContents.on('will-navigate', event => event.preventDefault());
  await window.loadFile(path.join(root, 'dist/client/index.html'));
  if (updateReceipt) {
    try { updates.reportStartup(await updateReceipt.consume(app.getVersion())); }
    catch (error) { console.error('Falha ao conferir o resultado da atualização:', error.message); }
  }
  booting = false;
}).catch(error => { console.error('Falha ao abrir NEXO:', error.message); dialog.showErrorBox('NEXO — Falha na abertura', 'Não foi possível iniciar o programa. ' + error.message); app.quit(); });
app.on('window-all-closed', () => { if (!booting) app.quit(); });
app.on('before-quit', event => {
  if (readyToQuit) return;
  event.preventDefault();
  if (quitting) return;
  quitting = true;
  void (async () => {
    await Promise.allSettled([...pendingOperations]);
    if (db) {
      try { await db.close(); }
      catch (error) {
        quitting = false;
        installUpdate = false;
        dialog.showErrorBox('NEXO — Fechamento interrompido', 'Não foi possível fechar os dados. Tente novamente antes de atualizar.');
        return;
      }
    }
    if (!installUpdate) {
      readyToQuit = true;
      app.quit();
      return;
    }
    try {
      await updateReceipt.stage(app.getVersion(), updates.status().version);
      if (updates.install()) {
        readyToQuit = true;
        return;
      }
    } catch (error) {
      console.error('Falha ao iniciar atualização:', error.message);
    }
    installUpdate = false;
    try { await updateReceipt.clear(); }
    catch (error) { console.error('Falha ao limpar a tentativa de atualização:', error.message); }
    try {
      db = reopenDatabase();
      quitting = false;
      dialog.showErrorBox('NEXO — Atualização interrompida', 'Não foi possível iniciar o instalador. A versão atual continua aberta.');
    } catch (error) {
      console.error('Falha ao reabrir os dados:', error.message);
      dialog.showErrorBox('NEXO — Atualização interrompida', 'Não foi possível reabrir os dados. Abra o NEXO novamente. A cópia anterior à atualização foi preservada.');
      readyToQuit = true;
      app.quit();
    }
  })();
});
