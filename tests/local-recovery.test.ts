import { expect, it } from 'vitest';
import { copyFile, mkdtemp, open, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openLocalDatabase } from '../src/local/sqlite';
import { initializeLocalCatalog } from '../src/local/catalog';
import { installLocalBackup, MAX_BACKUP_BYTES, restoreLocalBackup, stageBackup, validateLocalBackup } from '../src/local/recovery';
import { stageStartupBackup } from '../src/local/startup-recovery';

it('restaura cópia validada, preserva estado anterior e rejeita arquivo inválido sem tocar origem', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'nexo-recovery-'));
  const activeFile = path.join(folder, 'active.sqlite');
  let db = openLocalDatabase(activeFile);
  let previous;
  try {
    await initializeLocalCatalog(db);
    await db.query('INSERT INTO local_users VALUES(?,?,1)', ['first', 'Primeiro']);
    const backup = path.join(folder, 'backup.sqlite');
    await db.backup(backup);
    const incompatible = path.join(folder, 'incompatible.sqlite');
    await db.backup(incompatible);
    const altered = openLocalDatabase(incompatible);
    await altered.exec('DROP TRIGGER local_audit_immutable_delete');
    await altered.close();
    expect(() => validateLocalBackup(incompatible)).toThrow('incompatível');
    await db.query('INSERT INTO local_users VALUES(?,?,1)', ['later', 'Posterior']);
    const invalid = path.join(folder, 'invalid.sqlite');
    await writeFile(invalid, 'arquivo inválido');
    expect(() => validateLocalBackup(invalid)).toThrow();
    await expect(restoreLocalBackup(db, activeFile, invalid)).rejects.toThrow();
    expect(await db.query('SELECT id FROM local_users')).toHaveLength(2);
    await expect(restoreLocalBackup(db, activeFile, backup, async () => {
      throw new Error('Arquivo ocupado');
    })).rejects.toThrow('Arquivo ocupado');
    db = openLocalDatabase(activeFile);
    expect(await db.query('SELECT id FROM local_users')).toHaveLength(2);
    const result = await restoreLocalBackup(db, activeFile, backup);
    db = openLocalDatabase(activeFile);
    expect(await db.query('SELECT id FROM local_users')).toEqual([{ id: 'first' }]);
    previous = openLocalDatabase(result.previous);
    expect(await previous.query('SELECT id FROM local_users')).toHaveLength(2);
  } finally {
    if (previous) await previous.close();
    await db.close();
    await rm(folder, { recursive: true, force: true });
  }
});

it('recusa objetos adicionais nos dois fluxos e aceita estatísticas geradas pelo SQLite', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'nexo-schema-'));
  const active = path.join(folder, 'active.sqlite');
  const backup = path.join(folder, 'backup.sqlite');
  const db = openLocalDatabase(active);
  try {
    await initializeLocalCatalog(db);
    await db.exec('ANALYZE');
    await db.backup(backup);
    validateLocalBackup(backup);
    const altered = openLocalDatabase(backup);
    try {
      await altered.exec("CREATE TRIGGER sqliteX_shadow AFTER INSERT ON local_products BEGIN UPDATE local_products SET price_cents=0 WHERE id=NEW.id; END");
    } finally { await altered.close(); }
    const original = await readFile(active);
    expect(() => validateLocalBackup(backup)).toThrow('incompatível');
    await expect(restoreLocalBackup(db, active, backup)).rejects.toThrow('incompatível');
    await expect(stageStartupBackup(backup, folder)).rejects.toThrow('incompatível');
    expect(await readFile(active)).toEqual(original);
    expect((await readdir(folder)).filter(name => /restore-|recovery-candidate/.test(name))).toEqual([]);
  } finally { await db.close(); await rm(folder, { recursive: true, force: true }); }
});

it('instala os bytes preparados mesmo se o caminho selecionado for substituído', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'nexo-confirmed-copy-'));
  const active = path.join(folder, 'active.sqlite');
  const source = path.join(folder, 'source.sqlite');
  const replacement = path.join(folder, 'replacement.sqlite');
  const stage = path.join(folder, 'stage.sqlite');
  let db = openLocalDatabase(active);
  try {
    await initializeLocalCatalog(db);
    await db.query('INSERT INTO local_users VALUES(?,?,1)', ['original', 'Cópia original']);
    await db.backup(source);
    await db.query('INSERT INTO local_users VALUES(?,?,1)', ['replacement', 'Outra cópia']);
    await db.backup(replacement);
    await stageBackup(source, stage);
    validateLocalBackup(stage);
    await copyFile(replacement, source);
    validateLocalBackup(source);
    const restored = await installLocalBackup(db, active, stage);
    db = openLocalDatabase(active);
    expect(await db.query('SELECT id FROM local_users')).toEqual([{ id: 'original' }]);
    validateLocalBackup(restored.previous);
  } finally { await db.close(); await rm(folder, { recursive: true, force: true }); }
});

it('recusa backup acima do limite antes de criar cópia ou tocar os dados ativos', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'nexo-backup-limit-'));
  const active = path.join(folder, 'active.sqlite');
  const input = path.join(folder, 'oversized.sqlite');
  const db = openLocalDatabase(active);
  try {
    await initializeLocalCatalog(db);
    const selected = await open(input, 'wx');
    try { await selected.truncate(MAX_BACKUP_BYTES + 1); }
    finally { await selected.close(); }
    const before = await readdir(folder);
    await expect(restoreLocalBackup(db, active, input)).rejects.toThrow('1 GiB');
    await expect(stageStartupBackup(input, folder)).rejects.toThrow('1 GiB');
    expect(await readdir(folder)).toEqual(before);
    expect(await db.query('SELECT id FROM local_companies')).toHaveLength(2);
  } finally { await db.close(); await rm(folder, { recursive: true, force: true }); }
});
