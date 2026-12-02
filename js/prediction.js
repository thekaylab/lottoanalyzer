/**
 * prediction.js  —  로또 번호 추천 모듈 (v2 — 고정/제외 옵션 지원)
 *
 * 전역 네임스페이스: window.LottoPrediction
 * 의존: window.LottoAnalysis (선택적)
 *
 * ═══════════════════════════════════════════════════════════════
 * 옵션 파라미터 (모든 public 함수 공통)
 * ═══════════════════════════════════════════════════════════════
 *  options = {
 *    pinned:   number[]  반드시 포함할 번호 (기본: [])
 *    excluded: number[]  절대 포함하지 않을 번호 (기본: [])
 *    count:    number    생성 세트 수 (기본: 5)
 *  }
 *
 * ⚠️ 이 모듈은 통계적 패턴을 분석한 참고용 번호만 제공합니다.
 *    실제 당첨 예측이나 당첨 보장과는 무관합니다.
 *
 * @namespace LottoPrediction
 */
window.LottoPrediction = (function () {
  'use strict';

  // ─────────────────────────────────────────────────────────────
  // 1. 상수
  // ─────────────────────────────────────────────────────────────

  var ALL_NUMBERS = Array.from({ length: 45 }, function (_, i) { return i + 1; });
  var SETS_COUNT  = 5;
  var LOW_HIGH_BOUNDARY = 22;
  var RANGES = [
    { label: '1구간(1~9)',   min: 1,  max: 9  },
    { label: '2구간(10~19)', min: 10, max: 19 },
    { label: '3구간(20~29)', min: 20, max: 29 },
    { label: '4구간(30~39)', min: 30, max: 39 },
    { label: '5구간(40~45)', min: 40, max: 45 },
  ];
  var DISCLAIMER = '⚠️ 이 번호는 역대 당첨 데이터의 통계적 패턴을 참고한 추천 번호입니다. '
    + '실제 당첨을 예측하거나 보장하지 않습니다. '
    + '로또는 확률 게임으로, 모든 번호 조합의 당첨 확률은 동일합니다 (1/8,145,060).';


  // ─────────────────────────────────────────────────────────────
  // 2. 옵션 정규화 헬퍼
  // ─────────────────────────────────────────────────────────────

  /**
   * options 파라미터를 정규화해 기본값을 채운다.
   * @param   {Object|undefined} opts
   * @returns {{ pinned: number[], excluded: number[], count: number }}
   */
  function _resolveOptions(opts) {
    return {
      pinned:   (opts && Array.isArray(opts.pinned))   ? opts.pinned   : [],
      excluded: (opts && Array.isArray(opts.excluded)) ? opts.excluded : [],
      count:    (opts && typeof opts.count === 'number' && opts.count > 0)
                  ? opts.count : SETS_COUNT,
    };
  }

  /**
   * 제약 조건을 적용한 사용 가능 pool을 반환한다.
   * pinned, excluded 번호를 모두 제거한다.
   * @param   {{ pinned: number[], excluded: number[] }} o
   * @returns {number[]}
   */
  function _buildPool(o) {
    return ALL_NUMBERS.filter(function (n) {
      return o.pinned.indexOf(n) === -1 && o.excluded.indexOf(n) === -1;
    });
  }

  /**
   * 세트를 완성한다: pinned + picked를 합쳐 오름차순 정렬.
   * @param   {number[]} picked
   * @param   {number[]} pinned
   * @returns {number[]}
   */
  function _finalizeSet(picked, pinned) {
    return pinned.concat(picked).sort(function (a, b) { return a - b; });
  }


  // ─────────────────────────────────────────────────────────────
  // 3. 내부 헬퍼: 난수 / 샘플링
  // ─────────────────────────────────────────────────────────────

  function _sampleRandom(pool, count) {
    var arr    = pool.slice();
    var result = [];
    var n      = Math.min(count, arr.length);
    for (var i = 0; i < n; i++) {
      var j    = i + Math.floor(Math.random() * (arr.length - i));
      var temp = arr[i];
      arr[i]   = arr[j];
      arr[j]   = temp;
      result.push(arr[i]);
    }
    return result.sort(function (a, b) { return a - b; });
  }

  function _weightedSample(weightMap, count) {
    var pool = [];
    weightMap.forEach(function (w, n) {
      pool.push({ n: n, w: Math.max(w, 0.001) });
    });
    var picked = [];
    for (var i = 0; i < count && pool.length > 0; i++) {
      var total  = pool.reduce(function (sum, item) { return sum + item.w; }, 0);
      var rand   = Math.random() * total;
      var cum    = 0;
      var chosen = pool.length - 1;
      for (var j = 0; j < pool.length; j++) {
        cum += pool[j].w;
        if (rand <= cum) { chosen = j; break; }
      }
      picked.push(pool[chosen].n);
      pool.splice(chosen, 1);
    }
    return picked.sort(function (a, b) { return a - b; });
  }


  // ─────────────────────────────────────────────────────────────
  // 4. 내부 헬퍼: 번호 특성 계산
  // ─────────────────────────────────────────────────────────────

  function _sum(arr)          { return arr.reduce(function (a, b) { return a + b; }, 0); }
  function _oddCount(nums)    { return nums.filter(function (n) { return n % 2 !== 0; }).length; }
  function _lowCount(nums)    { return nums.filter(function (n) { return n <= LOW_HIGH_BOUNDARY; }).length; }
  function _uniqueLastDigits(nums) { return new Set(nums.map(function (n) { return n % 10; })).size; }
  function _coveredRanges(nums) {
    return RANGES.filter(function (r) {
      return nums.some(function (n) { return n >= r.min && n <= r.max; });
    }).length;
  }
  function _consecutivePairs(nums) {
    var sorted = nums.slice().sort(function (a, b) { return a - b; });
    var pairs  = 0;
    for (var i = 0; i < sorted.length - 1; i++) {
      if (sorted[i + 1] === sorted[i] + 1) pairs++;
    }
    return pairs;
  }

  function _balanceScore(nums) {
    var score = 0, sum = _sum(nums), odd = _oddCount(nums), low = _lowCount(nums);
    if (sum >= 100 && sum <= 180) score += 30;
    else if (sum >= 80  && sum <= 200) score += 15;
    else if (sum >= 60  && sum <= 220) score += 5;
    if (odd === 3) score += 25;
    else if (odd === 2 || odd === 4) score += 15;
    else if (odd === 1 || odd === 5) score += 5;
    if (low === 3) score += 20;
    else if (low === 2 || low === 4) score += 12;
    else if (low === 1 || low === 5) score += 4;
    score += _coveredRanges(nums) * 6;
    score += _uniqueLastDigits(nums) * 4;

    // AC (Arithmetic Complexity, 산술 복잡도) 검증 필터 (7~10 황금 구간)
    if (window.LottoAnalysis && window.LottoAnalysis.calcAC) {
      var acVal = window.LottoAnalysis.calcAC(nums).ac;
      if (acVal >= 7 && acVal <= 10) score += 20;
      else if (acVal >= 5 && acVal <= 6) score += 8;
      else score -= 15;
    }

    var consec = _consecutivePairs(nums);
    if (consec === 1) score += 5;
    else if (consec === 2) score += 2;
    else if (consec >= 3) score -= 20;
    return score;
  }


  function _calcFreqFallback(data, limit) {
    var slice = (limit > 0) ? data.slice(0, limit) : data;
    var freq  = new Map(ALL_NUMBERS.map(function (n) { return [n, 0]; }));
    slice.forEach(function (round) {
      round.numbers.forEach(function (n) { freq.set(n, (freq.get(n) || 0) + 1); });
    });
    return freq;
  }

  function _calcAbsentFallback(data) {
    return ALL_NUMBERS.map(function (num) {
      var absentFor = data.length;
      for (var i = 0; i < data.length; i++) {
        if (data[i].numbers.indexOf(num) !== -1) { absentFor = i; break; }
      }
      return { number: num, absentFor: absentFor };
    }).sort(function (a, b) { return b.absentFor - a.absentFor; });
  }


  // ─────────────────────────────────────────────────────────────
  // 5. 내부 헬퍼: reason 문자열
  // ─────────────────────────────────────────────────────────────

  function _basicStats(nums) {
    var odd = _oddCount(nums), low = _lowCount(nums);
    return '홀수 ' + odd + '개/짝수 ' + (6-odd) + '개 · 저 ' + low + '/고 ' + (6-low) + ' · 합계 ' + _sum(nums);
  }

  function _pinnedNote(pinned) {
    return pinned.length > 0 ? ' [고정: ' + pinned.sort(function(a,b){return a-b;}).join(', ') + '번]' : '';
  }

  function _reasonRandom(nums, pinned) {
    return '1~45 전체 번호에서 동일 확률로 무작위 선택한 번호입니다.' + _pinnedNote(pinned) + ' ' + _basicStats(nums) + '.';
  }

  function _reasonFrequency(nums, freq, totalRounds, pinned) {
    var counts   = nums.map(function (n) { return freq.get(n) || 0; });
    var avgCount = Math.round(counts.reduce(function (a, b) { return a + b; }, 0) / counts.length);
    var maxIdx   = counts.indexOf(Math.max.apply(null, counts));
    return '전체 ' + totalRounds + '회차 출현 빈도 가중 확률로 선택했습니다. 평균 ' + avgCount + '회 출현.' + _pinnedNote(pinned) + ' ' + _basicStats(nums) + '.';
  }

  function _reasonAbsent(nums, absentMap, pinned) {
    var absents    = nums.map(function (n) { return { n: n, for: absentMap.get(n) || 0 }; });
    var topAbsent  = absents.reduce(function (a, b) { return a.for >= b.for ? a : b; });
    var avgAbsent  = Math.round(absents.reduce(function (s, a) { return s + a.for; }, 0) / absents.length);
    return '최근 미출현 번호 우선 선택. ' + topAbsent.n + '번 ' + topAbsent.for + '회 연속 미출현. 평균 미출현 ' + avgAbsent + '회.' + _pinnedNote(pinned) + ' ' + _basicStats(nums) + '.';
  }

  function _reasonBalanced(nums, pinned) {
    var covered = RANGES.filter(function (r) {
      return nums.some(function (n) { return n >= r.min && n <= r.max; });
    }).map(function (r) { return r.label; });
    return '홀짝·저고·합계·구간 균형 최적화. ' + covered.join(' · ') + ' 분포.' + _pinnedNote(pinned) + ' ' + _basicStats(nums) + '.';
  }

  // ─────────────────────────────────────────────────────────────
  // 6. 알고리즘 1: 완전 랜덤
  // ─────────────────────────────────────────────────────────────

  function generateRandom(options) {
    var o    = _resolveOptions(options);
    var pool = _buildPool(o);
    var sets = [];
    for (var i = 0; i < o.count; i++) {
      var picked = _sampleRandom(pool, 6 - o.pinned.length);
      var nums   = _finalizeSet(picked, o.pinned);
      sets.push({ numbers: nums, reason: _reasonRandom(nums, o.pinned) });
    }
    return { type: 'random', label: '완전 랜덤', disclaimer: DISCLAIMER, sets: sets };
  }


  // ─────────────────────────────────────────────────────────────
  // 7. 알고리즘 2: 출현빈도 기반
  // ─────────────────────────────────────────────────────────────

  function generateFrequency(data, options) {
    if (!data || data.length === 0) return generateRandom(options);
    var o    = _resolveOptions(options);
    var pool = _buildPool(o);
    var freq = window.LottoAnalysis
      ? window.LottoAnalysis.calcFrequency(data, 0)
      : _calcFreqFallback(data, 0);

    // pool 번호만 가중치 Map에 포함
    var weights = new Map();
    pool.forEach(function (n) { weights.set(n, (freq.get(n) || 0) + 1); });

    var sets = [];
    for (var i = 0; i < o.count; i++) {
      var picked = _weightedSample(weights, 6 - o.pinned.length);
      var nums   = _finalizeSet(picked, o.pinned);
      sets.push({ numbers: nums, reason: _reasonFrequency(nums, freq, data.length, o.pinned) });
    }
    return { type: 'frequency', label: '출현빈도 기반', disclaimer: DISCLAIMER, sets: sets };
  }


  // ─────────────────────────────────────────────────────────────
  // 8. 알고리즘 3: 최근 미출현 번호
  // ─────────────────────────────────────────────────────────────

  function generateAbsent(data, options) {
    if (!data || data.length === 0) return generateRandom(options);
    var o          = _resolveOptions(options);
    var pool       = _buildPool(o);
    var absentList = window.LottoAnalysis
      ? window.LottoAnalysis.calcLongestAbsent(data)
      : _calcAbsentFallback(data);

    var absentMap = new Map(absentList.map(function (a) { return [a.number, a.absentFor]; }));

    // pool 내 번호만 가중치
    var weights = new Map();
    pool.forEach(function (n) {
      weights.set(n, Math.pow((absentMap.get(n) || 0) + 1, 1.8));
    });

    var sets = [];
    for (var i = 0; i < o.count; i++) {
      var picked = _weightedSample(weights, 6 - o.pinned.length);
      var nums   = _finalizeSet(picked, o.pinned);
      sets.push({ numbers: nums, reason: _reasonAbsent(nums, absentMap, o.pinned) });
    }
    return { type: 'absent', label: '최근 미출현 번호', disclaimer: DISCLAIMER, sets: sets };
  }


  // ─────────────────────────────────────────────────────────────
  // 9. 알고리즘 4: 균형형
  // ─────────────────────────────────────────────────────────────

  function generateBalanced(data, options) {
    var o    = _resolveOptions(options);
    var pool = _buildPool(o);
    var sets = [];
    for (var s = 0; s < o.count; s++) {
      var best = null, bestScore = -Infinity;
      for (var attempt = 0; attempt < 300; attempt++) {
        var candidate = _buildBalancedCandidate(pool, o.pinned);
        var score     = _balanceScore(candidate);
        if (score > bestScore) { bestScore = score; best = candidate; }
      }
      sets.push({ numbers: best, reason: _reasonBalanced(best, o.pinned) });
    }
    return { type: 'balanced', label: '균형형', disclaimer: DISCLAIMER, sets: sets };
  }

  function _buildBalancedCandidate(pool, pinned) {
    var picked = [];
    var need   = 6 - pinned.length;

    // 5구간에서 각 1개씩 (pool 내 번호만)
    var covered = 0;
    for (var r = 0; r < RANGES.length && covered < need; r++) {
      var zone = pool.filter(function (n) {
        return n >= RANGES[r].min && n <= RANGES[r].max && picked.indexOf(n) === -1;
      });
      if (zone.length > 0) {
        picked.push(zone[Math.floor(Math.random() * zone.length)]);
        covered++;
      }
    }

    // 부족한 경우 남은 pool에서 채움
    while (picked.length < need) {
      var remaining = pool.filter(function (n) { return picked.indexOf(n) === -1; });
      if (remaining.length === 0) break;
      picked.push(remaining[Math.floor(Math.random() * remaining.length)]);
    }

    return _finalizeSet(picked, pinned);
  }


  // ─────────────────────────────────────────────────────────────
  // 10. 알고리즘 5: AI Mix
  // ─────────────────────────────────────────────────────────────

  // 한 회차의 확률은 여섯 번호의 가중치 곱을 가능한 모든 조합의 가중치 합으로 나눈 값이다.
  // sums[k]는 지금까지 본 번호로 만들 수 있는 k개 조합의 가중치 합이다.
  function _logDrawProbability(weights, winners) {
    const sums = [1, 0, 0, 0, 0, 0, 0];
    for (const n of ALL_NUMBERS) {
      for (let k = 6; k >= 1; k--) sums[k] += weights[n] * sums[k - 1];
    }
    return winners.reduce((score, n) => score + Math.log(weights[n]), 0) - Math.log(sums[6]);
  }

  // 52회의 균등 사전 관측값으로 작은 표본을 보정한 뒤 번호별 출현 오즈를 구한다.
  function _odds(counts, rounds) {
    const priorHits = 52 * 6 / 45;
    return counts.map(hits => (hits + priorHits) / (rounds - hits + 52 - priorHits));
  }

  function _weeklyModel(data) {
    const all = Array(46).fill(0), recent = Array(46).fill(0);
    const validation = Math.min(104, Math.max(0, data.length - 52));
    const gain = [0, 0, 0]; // 균등, 누적, 최근 52회의 균등 대비 로그 우도
    const logUniform = -Math.log(8145060);
    let seen = 0;
    for (let i = data.length - 1; i >= 0; i--, seen++) {
      const winners = data[i].numbers;
      if (i < validation) {
        gain[1] += _logDrawProbability(_odds(all, seen), winners) - logUniform;
        gain[2] += _logDrawProbability(_odds(recent, 52), winners) - logUniform;
      }
      for (const n of winners) { all[n]++; recent[n]++; }
      if (seen >= 52) for (const n of data[i + 52].numbers) recent[n]--;
    }
    const peak = Math.max(...gain);
    const evidence = gain.map(g => Math.exp(g - peak));
    const total = evidence.reduce((a, b) => a + b);
    const mix = evidence.map(v => v / total);
    const longOdds = _odds(all, seen), shortOdds = _odds(recent, Math.min(52, seen));
    // 균등 모형은 모든 조합에 같은 상수를 더하므로 순위식에서 생략한다.
    const score = all.map((_, n) => mix[1] * Math.log(longOdds[n]) + mix[2] * Math.log(shortOdds[n]));
    return { score, mix, validation, spread: validation < 104 || Math.max(gain[1], gain[2]) < Math.log(10) };
  }

  // 번호를 사용 횟수, 모형 점수 순으로 정렬한다. 같은 깊이에서 뒤로 갈수록
  // 가능한 최선의 조합도 나빠지므로 이미 찾은 해보다 나쁜 가지는 건너뛴다.
  function _bestWeeklySet(pool, pinned, used, model, blocked) {
    const need = 6 - pinned.length;
    const ranked = pool.map(n => ({ n, uses: model.spread ? used[n] : 0, score: model.score[n] }))
      .sort((a, b) => a.uses - b.uses || b.score - a.score || a.n - b.n);
    let best = null, bestUses = Infinity, bestScore = -Infinity;
    const picked = [];
    function search(start, left, uses, score) {
      if (!left) {
        const numbers = _finalizeSet(picked, pinned);
        if (!blocked.has(numbers.join(',')) && (uses < bestUses || (uses === bestUses && score > bestScore))) {
          best = numbers; bestUses = uses; bestScore = score;
        }
        return;
      }
      for (let i = start; i <= ranked.length - left; i++) {
        let minUses = uses, maxScore = score;
        for (let j = i; j < i + left; j++) {
          minUses += ranked[j].uses;
          maxScore += ranked[j].score;
        }
        if (minUses > bestUses || (minUses === bestUses && maxScore <= bestScore)) break;
        const item = ranked[i];
        picked.push(item.n);
        search(i + 1, left - 1, uses + item.uses, score + item.score);
        picked.pop();
      }
    }
    search(0, need, 0, 0);
    return best;
  }

  function generateAIMix(data, options) {
    if (!data || !data.length) return generateRandom(options);
    const o = _resolveOptions(options);
    if (!Number.isSafeInteger(o.count) || o.pinned.length > 6 ||
        [...o.pinned, ...o.excluded].some(n => !Number.isInteger(n) || n < 1 || n > 45) ||
        new Set([...o.pinned, ...o.excluded]).size !== o.pinned.length + o.excluded.length) {
      throw new RangeError('고정·제외 번호 또는 세트 수를 확인해 주세요.');
    }
    const pool = _buildPool(o);
    if (pool.length < 6 - o.pinned.length) throw new RangeError('사용 가능한 번호가 6개보다 적습니다.');
    const model = _weeklyModel(data);
    const used = Array(46).fill(0);
    const blocked = new Set();
    for (const numbers of (options && options.keepSets) || []) {
      blocked.add(_finalizeSet(numbers, []).join(','));
      for (const n of numbers) used[n]++;
    }
    for (const numbers of (options && options.skipSets) || []) blocked.add(_finalizeSet(numbers, []).join(','));
    const targetRound = data[0].round + 1;
    const sets = [];
    while (sets.length < o.count) {
      const numbers = _bestWeeklySet(pool, o.pinned, used, model, blocked);
      if (!numbers) break;
      blocked.add(numbers.join(','));
      for (const n of numbers) used[n]++;
      const reason = model.spread
        ? '세트 간 겹침을 줄인 뒤 누적·최근 출현 점수가 높은 조합을 선택했습니다.'
        : '누적·최근 출현 점수를 합산해 서로 다른 조합을 높은 점수 순으로 선택했습니다.';
      sets.push({ numbers, reason: targetRound + '회 추천 · ' + reason });
    }
    return {
      type: 'ai-mix', label: '주간 분석', disclaimer: DISCLAIMER, sets, targetRound,
      basisRound: data[0].round, modelVersion: 'weekly-v1', mix: model.mix,
      validationRounds: model.validation, spread: model.spread
    };
  }

  // ─────────────────────────────────────────────────────────────
  // 11. 전체 알고리즘 일괄 실행
  // ─────────────────────────────────────────────────────────────

  function generateAll(data, options) {
    return {
      random:     generateRandom(options),
      frequency:  generateFrequency(data, options),
      absent:     generateAbsent(data, options),
      balanced:   generateBalanced(data, options),
      aiMix:      generateAIMix(data, options),
      disclaimer: DISCLAIMER,
    };
  }


  // ─────────────────────────────────────────────────────────────
  // 공개 API
  // ─────────────────────────────────────────────────────────────
  return {
    generateAll:       generateAll,
    generateRandom:    generateRandom,
    generateFrequency: generateFrequency,
    generateAbsent:    generateAbsent,
    generateBalanced:  generateBalanced,
    generateAIMix:     generateAIMix,
    DISCLAIMER:        DISCLAIMER,
  };

})();
