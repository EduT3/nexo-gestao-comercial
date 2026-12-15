const path = require('node:path');
const { pathToFileURL } = require('node:url');

const runtime = name => import(pathToFileURL(path.join(__dirname, '..', 'dist', 'local-runtime', 'local', name)).href);

async function inspect(task, file, staged) {
  if (task === 'xlsx') return require('./excel.cjs').parseProductRows(file);
  const { DatabaseSync } = require('node:sqlite');
  const limits = new DatabaseSync(':memory:');
  try {
    // SQLite's heap limit applies to all connections within this disposable process.
    limits.exec('PRAGMA hard_heap_limit=134217728');
    const recovery = await runtime('recovery.js');
    if (task === 'backup') return recovery.validateLocalBackup(file);
    if (task === 'verify-staged-backup') return recovery.validateLocalBackup(file, { external: true });
    if (task === 'stage-backup' || task === 'stage-startup-backup') {
      await recovery.stageBackup(file, staged);
      if (task === 'stage-backup') return recovery.validateLocalBackup(staged, { external: true });
      return (await runtime('startup-recovery.js')).inspectStartupBackup(staged);
    }
    throw new Error('Validação desconhecida.');
  } finally { limits.close(); }
}

inspect(...process.argv.slice(2)).then(
  result => process.send({ result }, () => process.disconnect()),
  failure => process.send({ error: failure.message.slice(0, 1024) }, () => process.disconnect()),
);
