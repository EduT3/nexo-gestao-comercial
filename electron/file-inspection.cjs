const { fork } = require('node:child_process');
const path = require('node:path');

function inspectFile(task, ...files) {
  return new Promise((resolve, reject) => {
    const child = fork(path.join(__dirname, 'file-inspection-worker.cjs'), [task, ...files], {
      env: { ...process.env, NODE_OPTIONS: '', ELECTRON_RUN_AS_NODE: '1' },
      execArgv: ['--max-old-space-size=192'],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      windowsHide: true,
    });
    let expired = false;
    let reply;
    const timeout = setTimeout(() => {
      expired = true;
      child.kill();
    }, task === 'xlsx' ? 15_000 : 60_000);
    child.once('message', value => { reply = value; });
    child.once('error', () => {
      clearTimeout(timeout);
      reject(new Error('Não foi possível iniciar a validação do arquivo.'));
    });
    child.once('close', code => {
      clearTimeout(timeout);
      if (expired) reject(new Error('O arquivo excedeu o tempo permitido de validação.'));
      else if (code !== 0 || !reply) reject(new Error('A validação foi interrompida. Confira o formato e o tamanho do arquivo.'));
      else if (reply.error) reject(new Error(reply.error));
      else resolve(reply.result);
    });
  });
}

module.exports = { inspectFile };
