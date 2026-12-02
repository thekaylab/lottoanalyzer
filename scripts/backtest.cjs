// Run with Node.js from any directory. An optional Git revision adds the previous AI Mix.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/lotto.json'), 'utf8')).data;
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Each algorithm gets its own Math object. Live generators keep the browser's RNG.
function loadPrediction(source, analysis) {
  const scope = {};
  const math = Object.create(Math);
  new Function('window', 'Math', analysis)(scope, math);
  new Function('window', 'Math', source)(scope, math);
  return { api: scope.LottoPrediction, math };
}
function seeded(round) {
  let state = (Math.imul(round, 0x9e3779b1) ^ 1) >>> 0;
  return () => {
    let t = state = (state + 0x6d2b79f5) >>> 0;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const current = loadPrediction(read('js/prediction.js'), read('js/analysis.js'));
const models = [
  ['주간 분석', current, (api, history) => api.generateAIMix(history)],
  ['균등 무작위', current, api => api.generateRandom()]
];
const revision = process.argv[2];
if (revision) {
  const snapshot = file => execFileSync('git', ['show', revision + ':' + file], { cwd: root, encoding: 'utf8' });
  const previous = loadPrediction(snapshot('js/prediction.js'), snapshot('js/analysis.js'));
  models.push(['이전 AI Mix', previous, (api, history) => api.generateAIMix(history)]);
}

const rounds = Math.min(500, data.length - 156);
if (rounds < 1) throw new Error('순차 검증용 이력이 부족합니다.');
console.log(data[rounds - 1].round + '~' + data[0].round + '회 · 회차마다 5세트 · 보너스 제외');
for (const [name, model, generate] of models) {
  let totalHits = 0, jackpots = 0, threeOrMore = 0, coverage = 0;
  for (let i = rounds - 1; i >= 0; i--) {
    const target = data[i], history = data.slice(i + 1);
    model.math.random = seeded(target.round);
    const { sets } = generate(model.api, history);
    if (sets.length !== 5) throw new Error('추천 세트 수 오류');
    const hits = sets.map(s => s.numbers.filter(n => target.numbers.includes(n)).length);
    totalHits += hits.reduce((a, b) => a + b);
    jackpots += hits.includes(6);
    threeOrMore += hits.some(count => count >= 3);
    coverage += new Set(sets.flatMap(s => s.numbers)).size;
  }
  console.log(name, {
    '1등 회차': jackpots,
    '3개 이상 일치 회차': threeOrMore,
    '세트당 평균 일치': (totalHits / (rounds * 5)).toFixed(3),
    '서로 다른 번호': (coverage / rounds).toFixed(1)
  });
}
const weekly = current.api.generateAIMix(data);
console.log(weekly.targetRound + '회 주간 추천', weekly.sets.map(s => s.numbers.join(' ')));
