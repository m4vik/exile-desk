import assert from 'node:assert/strict';
import test from 'node:test';
import {rankLeagueStartCandidates, type Pair} from '../shared/market.ts';

test('rankLeagueStartCandidates ранжирует ликвидные пары с заметным движением выше малоликвидных', () => {
  const pairs: Pair[] = [
    {base: 'divine', quote: 'exalted', rate: 120, previousRate: 112, baseVolume: 4500, quoteVolume: 540000, hour: 1000},
    {base: 'chaos', quote: 'exalted', rate: 4.2, previousRate: 4.1, baseVolume: 22000, quoteVolume: 92400, hour: 1000},
    {base: 'rare_oil', quote: 'exalted', rate: 50, previousRate: 40, baseVolume: 3, quoteVolume: 150, hour: 1000},
    {base: 'zero_vol', quote: 'exalted', rate: 10, previousRate: 10, baseVolume: 0, quoteVolume: 0, hour: 1000},
  ];
  const ranked = rankLeagueStartCandidates(pairs, 3);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].pair.base, 'divine');
  assert.ok((ranked[0].hourlyChangePct ?? 0) > 7);
  assert.ok(!ranked.some(r => r.pair.base === 'zero_vol'));
});
