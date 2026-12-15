const { open } = require('node:fs/promises');

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ENTRY_BYTES = 16 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 32 * 1024 * 1024;
const MAX_ENTRIES = 512;
const MAX_MERGED_CELLS = 20_000;

class XlsxLimitError extends Error {}

async function readInput(source) {
  const input = await open(source, 'r');
  try {
    const info = await input.stat();
    if (!info.isFile()) throw new Error('Arquivo inválido.');
    if (info.size > MAX_FILE_BYTES) throw new XlsxLimitError('A planilha excede 5 MB. Divida a importação em arquivos menores.');
    const buffer = Buffer.allocUnsafe(info.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await input.read(buffer, offset, buffer.length - offset, null);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== info.size) throw new Error('O arquivo mudou durante a leitura.');
    return buffer.subarray(0, offset);
  } finally { await input.close(); }
}

function inflate(entry, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let length = 0;
    const stream = entry.internalStream('uint8array');
    stream.on('data', chunk => {
      length += chunk.length;
      if (length > maxBytes) {
        stream.pause();
        reject(new XlsxLimitError('O conteúdo descompactado da planilha excede o limite de importação.'));
      } else chunks.push(chunk);
    }).on('error', reject).on('end', () => resolve(Buffer.concat(chunks, length))).resume();
  });
}

function cell(address) {
  const match = /^([A-Z]{1,3})([1-9][0-9]{0,6})$/.exec(address);
  if (!match) throw new Error('Referência de célula inválida.');
  const col = [...match[1]].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0);
  const row = Number(match[2]);
  if (col > 16384 || row > 1048576) throw new Error('Referência de célula inválida.');
  return { col, row };
}

function inspectWorksheet(bytes, remaining) {
  let sax;
  try { sax = require('sax'); }
  catch { sax = require('./sax.cjs'); }
  const reader = sax.parser(true);
  reader.ondoctype = () => { throw new Error('Formato XML inválido.'); };
  reader.onopentag = node => {
    if (node.name !== 'mergeCell') return;
    const range = String(node.attributes.ref ?? '').split(':');
    if (range.length > 2) throw new Error('Intervalo de células inválido.');
    const first = cell(range[0]);
    const last = cell(range.at(-1));
    remaining -= (Math.abs(last.col - first.col) + 1) * (Math.abs(last.row - first.row) + 1);
    if (remaining < 0) throw new XlsxLimitError('A planilha excede o limite de células mescladas.');
  };
  const xml = bytes.toString('utf8');
  for (let offset = 0; offset < xml.length; offset += 16384) reader.write(xml.slice(offset, offset + 16384));
  reader.close();
  return remaining;
}

async function readBoundedWorkbook(source) {
  let JSZip;
  try { JSZip = require('jszip'); }
  catch { JSZip = require('./jszip.cjs'); }
  const archive = await JSZip.loadAsync(await readInput(source));
  const entries = Object.values(archive.files);
  if (entries.length > MAX_ENTRIES) throw new XlsxLimitError('A planilha contém arquivos internos demais.');
  const bounded = new JSZip();
  let expanded = 0;
  let mergeBudget = MAX_MERGED_CELLS;
  for (const entry of entries) {
    if (entry.dir) continue;
    const bytes = await inflate(entry, Math.min(MAX_ENTRY_BYTES, MAX_EXPANDED_BYTES - expanded));
    expanded += bytes.length;
    if (/xl\/worksheets\/sheet\d+\.xml/.test(entry.name)) mergeBudget = inspectWorksheet(bytes, mergeBudget);
    // ExcelJS only receives the bounded, normalized entries that were actually inflated.
    bounded.file(entry.name, bytes, { createFolders: false });
  }
  return bounded.generateAsync({ type: 'uint8array', compression: 'STORE' });
}

module.exports = { readBoundedWorkbook, XlsxLimitError };
