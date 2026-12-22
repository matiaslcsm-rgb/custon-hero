'use strict';

// Runs the tests of tests.html outside the browser:  node tools/run-tests.js [jobs]
// It loads the same scripts, in the same order, with a stand-in for the page. Every test runs, shared out among
// `jobs` threads (each test builds its own arena, so they do not depend on each other).

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const root = path.join(__dirname, '..');

async function work() {
  const elements = {};
  const makeElement = () => ({ textContent: '', className: '', children: [], append(child) { this.children.push(child); } });
  const context = vm.createContext({
    console,
    testShard: workerData,
    document: {
      title: '',
      getElementById: (id) => elements[id] || (elements[id] = makeElement()),
      createElement: makeElement,
    },
    fetch: async (file) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) }),
  });
  const page = fs.readFileSync(path.join(root, 'tests.html'), 'utf8');
  for (const [, file] of page.matchAll(/<script src="([^"]+)"/g)) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
  }
  await vm.runInContext('testRun', context);
  const rows = (elements.results || makeElement()).children;
  parentPort.postMessage({
    total: vm.runInContext('tests.length', context),
    ran: rows.length,
    failed: rows.filter((row) => row.className === 'fail').map((row) => row.textContent),
    summary: elements.summary.textContent,
  });
}

async function main() {
  const jobs = Number(process.argv[2]) || Math.max(1, Math.min(6, Math.floor(os.cpus().length / 2)));
  const parts = await Promise.all(Array.from({ length: jobs }, (_, index) => new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: { index, count: jobs } });
    worker.on('message', resolve);
    worker.on('error', reject);
  })));
  const total = parts[0].total;
  const ran = parts.reduce((sum, part) => sum + part.ran, 0);
  const failed = parts.flatMap((part) => part.failed);
  for (const line of failed) console.log(line);
  // A part that ran nothing says why in its summary (the data did not load).
  if (ran !== total) console.log(`Corrieron ${ran} de ${total}. ${parts[0].summary}`);
  const good = ran === total && !failed.length;
  console.log(`${good ? '✅' : '❌'} ${ran - failed.length}/${total} pruebas`);
  process.exit(good ? 0 : 1);
}

(isMainThread ? main() : work()).catch((error) => {
  console.error(error);
  process.exit(1);
});
