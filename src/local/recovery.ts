import { DatabaseSync } from 'node:sqlite';
import { open, rename, statfs, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { LocalDatabase } from './sqlite.js';
import { LOCAL_CATALOG_SCHEMA } from './catalog.js';
import { LOCAL_RELATED_SCHEMA, LOCAL_PRODUCT_CATEGORY_SCHEMA } from './related-schema.js';
import { LOCAL_STOCK_SCHEMA } from './stock-schema.js';
import { LOCAL_PURCHASE_SCHEMA, LEGACY_LOCAL_PURCHASE_SCHEMA } from './purchase-schema.js';

import { LOCAL_CASH_SCHEMA } from './cash-schema.js';
import { LOCAL_SALE_SCHEMA } from './sale-schema.js';
import { LOCAL_CANCELLATION_SCHEMA } from './cancellation-schema.js';
import { LOCAL_SETTLEMENT_SCHEMA } from './settlement-schema.js';
import { LOCAL_RECEIVABLE_SCHEMA } from './receivable-schema.js';
import { LOCAL_ACCESS_SCHEMA } from './access-schema.js';
/** Inspect only: opening an unknown backup must never migrate or modify it. */
export function validateLocalBackup(file: string, { external = false } = {}) {
  const engine = new DatabaseSync(file, { readOnly: true });
  const reference = new DatabaseSync(':memory:');
  try {
    engine.exec('PRAGMA trusted_schema=OFF');
    const version = Number(engine.prepare('PRAGMA user_version').get()?.user_version);
    if (![0,1,2,3,4,5,6,7,8,9,10,11,12].includes(version)) throw new Error('Versão de backup incompatível com este NEXO.');
    reference.exec(LOCAL_CATALOG_SCHEMA);
    if (version >= 2) reference.exec(LOCAL_RELATED_SCHEMA);
    if (version >= 3) reference.exec(LOCAL_PRODUCT_CATEGORY_SCHEMA);
    if (version >= 4) reference.exec(LOCAL_STOCK_SCHEMA);
    if (version >= 5) reference.exec(version>=12?LOCAL_PURCHASE_SCHEMA:LEGACY_LOCAL_PURCHASE_SCHEMA);
    if (version >= 6) reference.exec(LOCAL_CASH_SCHEMA);
    if (version >= 7) reference.exec(LOCAL_SALE_SCHEMA);
    if (version >= 8) reference.exec(LOCAL_CANCELLATION_SCHEMA);
    if (version >= 9) reference.exec(LOCAL_SETTLEMENT_SCHEMA);
    if (version >= 10) reference.exec(LOCAL_RECEIVABLE_SCHEMA);
    if (version >= 11) reference.exec(LOCAL_ACCESS_SCHEMA);
    const definitions = "SELECT type,name,tbl_name,sql FROM sqlite_master WHERE NOT (type='table' AND name=tbl_name AND (coalesce(sql,'')='CREATE TABLE sqlite_stat1(tbl,idx,stat)' AND name='sqlite_stat1' OR coalesce(sql,'')='CREATE TABLE sqlite_stat4(tbl,idx,neq,nlt,ndlt,sample)' AND name='sqlite_stat4')) ORDER BY type,name";
    const expected = reference.prepare(definitions).all();
    const actual = engine.prepare(definitions + ' LIMIT ?').all(expected.length + 1);
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error('Formato de backup incompatível com esta versão do NEXO.');
    }
    if (engine.prepare('PRAGMA integrity_check(1)').get()?.integrity_check !== 'ok') throw new Error('Cópia de segurança danificada.');
    if (engine.prepare('PRAGMA foreign_key_check').get()) throw new Error('Cópia contém vínculos inválidos.');
    const companies = engine.prepare('SELECT id FROM local_companies ORDER BY id LIMIT 3').all();
    const ids = companies.map(row => row.id);
    if (ids[0] !== 'adega-jg' || ids.length < 1 || ids.length > 2 || (ids.length === 2 && ids[1] !== 'deposito-jg')) {
      throw new Error('O arquivo não pertence ao NEXO.');
    }
    if (external) {
      const visibleUsers = 'FROM local_users u WHERE u.active=1 AND EXISTS (SELECT 1 FROM local_memberships m WHERE m.user_id=u.id AND m.active=1)';
      if (engine.prepare('SELECT 1 ' + visibleUsers + ' LIMIT 1 OFFSET 1000').get()
        || engine.prepare('SELECT 1 ' + visibleUsers + ' AND (octet_length(u.id)>36 OR octet_length(u.name)>400) LIMIT 1').get()) {
        throw new Error('A lista de usuários do backup excede os limites da recuperação.');
      }
    }
  } finally { reference.close(); engine.close(); }
}

export const MAX_BACKUP_BYTES = 1024 * 1024 * 1024;
const RESERVED_BYTES = 64n * 1024n * 1024n;

export async function discardStagedBackup(staged: string) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    await unlink(staged + suffix).catch(() => undefined);
  }
}

/** Read the selected file through one handle and create an exclusive local snapshot. */
export async function stageBackup(source: string, staged: string) {
  const input = await open(source, 'r');
  let created = false;
  try {
    const info = await input.stat();
    if (!info.isFile() || !info.size) throw new Error('Selecione um arquivo de backup válido.');
    if (info.size > MAX_BACKUP_BYTES) throw new Error('O backup excede o limite de 1 GiB.');
    const space = await statfs(path.dirname(staged), { bigint: true });
    if (space.bavail * space.bsize < BigInt(info.size) + RESERVED_BYTES) {
      throw new Error('Espaço livre insuficiente para preparar o backup.');
    }
    const output = await open(staged, 'wx', 0o600);
    created = true;
    try {
      const buffer = Buffer.allocUnsafe(256 * 1024);
      let remaining = info.size;
      while (remaining > 0) {
        const { bytesRead } = await input.read(buffer, 0, Math.min(buffer.length, remaining), null);
        if (!bytesRead) throw new Error('O arquivo de backup mudou durante a leitura.');
        await output.writeFile(buffer.subarray(0, bytesRead));
        remaining -= bytesRead;
      }
      if ((await input.read(buffer, 0, 1, null)).bytesRead) throw new Error('O arquivo de backup mudou durante a leitura.');
      await output.sync();
    } finally { await output.close(); }
  } catch (error) {
    if (created) await unlink(staged).catch(() => undefined);
    throw error;
  } finally { await input.close(); }
}

/** Caller owns confirmation and the lifecycle of the private validated snapshot. */
export async function installLocalBackup(db: LocalDatabase, activeFile: string, staged: string,
  replace: (source: string, destination: string) => Promise<void> = rename) {
  const previous = `${activeFile}.before-restore-${randomUUID()}.sqlite`;
  const active = await db.query('PRAGMA page_count');
  const pageSize = await db.query('PRAGMA page_size');
  const bytes = BigInt(String(active[0]!.page_count)) * BigInt(String(pageSize[0]!.page_size));
  const space = await statfs(path.dirname(activeFile), { bigint: true });
  if (space.bavail * space.bsize < bytes + RESERVED_BYTES) throw new Error('Espaço insuficiente para preservar os dados atuais.');
  await db.backup(previous);
  await db.close();
  for (const suffix of ['-wal', '-shm']) {
    await unlink(`${activeFile}${suffix}`).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
  await replace(staged, activeFile);
  return { previous };
}

export async function restoreLocalBackup(db: LocalDatabase, activeFile: string, backupFile: string,
  replace: (source: string, destination: string) => Promise<void> = rename) {
  const staged = `${activeFile}.restore-${randomUUID()}`;
  await stageBackup(backupFile, staged);
  try {
    validateLocalBackup(staged, { external: true });
    return await installLocalBackup(db, activeFile, staged, replace);
  } finally {
    await discardStagedBackup(staged);
  }
}
