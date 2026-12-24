import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_POINTS, MAX_SERIES, chartData, niceTicks, pieSlices } from '../charts.js';

test('axis steps are round, include zero, and carry no floating point noise', () => {
  assert.deepEqual(niceTicks(0, 97), [0, 50, 100]);
  assert.deepEqual(niceTicks(0.1, 0.34), [0, 0.1, 0.2, 0.3, 0.4]);
  assert.deepEqual(niceTicks(-12, 30), [-20, 0, 20, 40]);
  assert.deepEqual(niceTicks(0, 0), [0, 0.5]);
  assert.ok(niceTicks(0, 1e12).at(-1) >= 1e12);
});

test('what is not a number is a gap, never a zero', () => {
  assert.deepEqual(chartData({ labels: ['a'], series: [{ name: 'x', values: ['3', 'n/a', null, '', true] }] }), {
    labels: ['a', '2', '3', '4', '5'], series: [{ name: 'x', values: [3, null, null, null, null] }],
  });
  assert.deepEqual(chartData({}), { labels: [], series: [] });
});

test('huge input is bounded', () => {
  const values = Array.from({ length: 5000 }, (_unused, i) => i);
  const data = chartData({ series: Array.from({ length: 50 }, () => ({ values })) });
  assert.equal(data.series.length, MAX_SERIES);
  assert.equal(data.labels.length, MAX_POINTS);
});

test('a pie adds small slices up instead of repeating colors, and its shares make a whole', () => {
  const slices = pieSlices(chartData({ data: Array.from({ length: 12 }, (_unused, i) => ({ label: `${i}`, value: 1 })) }), 'Others');
  assert.equal(slices.length, MAX_SERIES);
  assert.deepEqual([slices.at(-1).label, slices.at(-1).value], ['Others', 5]);
  assert.ok(Math.abs(slices.at(-1).end - 1) < 1e-9);
  assert.deepEqual(pieSlices(chartData({ data: [{ label: 'x', value: -1 }] }), ''), []);
});
