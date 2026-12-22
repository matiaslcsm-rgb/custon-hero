'use strict';

// The bench in the console:  node tools/bench.js [matches] [max rounds] [first seed] [jobs]
// Same as banco.html (the work is in js/bench.js), without opening the browser. The matches are shared out among
// `jobs` threads; each seed plays the same match however many there are.

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const root = path.join(__dirname, '..');

function loadGame() {
  const context = vm.createContext({
    console,
    fetch: async (file) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) }),
  });
  // The same scripts as banco.html, in its order (its inline script needs the DOM and is left out).
  const page = fs.readFileSync(path.join(root, 'banco.html'), 'utf8');
  for (const [, file] of page.matchAll(/<script src="([^"]+)"/g)) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
  }
  return vm.runInContext('loadDB()', context).then(() => context);
}

// Plays the seeds it is handed one at a time, so a long match does not hold the others back.
async function work() {
  const context = await loadGame();
  const tally = context.createBenchTally();
  parentPort.on('message', (seed) => {
    if (seed === null) {
      parentPort.postMessage({ tally });
      parentPort.close();
      return;
    }
    const played = context.playBenchMatch(seed, workerData.maxRounds);
    context.tallyBenchMatch(tally, played);
    parentPort.postMessage({ seed, over: played.match.over, round: played.match.round, winner: played.winner.game.hero.name });
  });
  parentPort.postMessage({ ready: true });
}

async function main() {
  const matches = Number(process.argv[2] || 20);
  const maxRounds = Number(process.argv[3] || 30);
  const firstSeed = Number(process.argv[4] || 1);
  const jobs = Math.min(matches, Number(process.argv[5]) || Math.max(1, Math.floor(os.cpus().length / 2)));
  const context = await loadGame();
  const started = Date.now();
  const total = context.createBenchTally();
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: jobs }, () => new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: { maxRounds } });
    worker.on('error', reject);
    worker.on('message', (message) => {
      if (message.tally) {
        context.mergeBenchTally(total, message.tally);
        resolve();
        return;
      }
      if (message.seed !== undefined) {
        const how = message.over ? `terminó en la ronda ${message.round}` : `cortada en la ronda ${message.round}`;
        console.log(`partida ${++done}/${matches} (semilla ${message.seed}): ${how}, ganó ${message.winner}`);
      }
      worker.postMessage(next < matches ? firstSeed + next++ : null);
    });
  })));
  console.log(`\n${context.benchReport(total, maxRounds).join('\n')}`);
  console.log(`\nTardó ${((Date.now() - started) / 1000).toFixed(0)} s con ${jobs} procesos.`);
}

(isMainThread ? main() : work()).catch((error) => {
  console.error(error);
  process.exit(1);
});
