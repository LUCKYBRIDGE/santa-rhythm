import assert from 'node:assert/strict';
import test from 'node:test';
import { canvasDensity, guessQuality, limitCanvas, noteRound, readQuality } from '../web/quality.mjs';

function memory(values = {}) {
  return { values, getItem: key => values[key] ?? null, setItem: (key, value) => { values[key] = value; }, removeItem: key => { delete values[key]; } };
}

test('기기를 보고 처음 모드를 정하고, 알 수 없으면 가벼운 저사양으로 둔다', () => {
  assert.equal(guessQuality({ deviceMemory: 4, hardwareConcurrency: 8 }), 'low');
  assert.equal(guessQuality({ deviceMemory: 8, hardwareConcurrency: 4 }), 'low');
  assert.equal(guessQuality({ deviceMemory: 8, hardwareConcurrency: 8 }), 'high');
  assert.equal(guessQuality({ hardwareConcurrency: 8 }), 'low');
  assert.equal(guessQuality({}), 'low');
  assert.equal(guessQuality({ deviceMemory: 8, hardwareConcurrency: 8, connection: { saveData: true } }), 'low');
});

test('고른 모드가 기기 추측보다 앞선다', () => {
  const device = { deviceMemory: 2, hardwareConcurrency: 2 };
  assert.deepEqual(readQuality({ storage: memory(), device }), { mode: 'low', chosen: false });
  assert.deepEqual(readQuality({ storage: memory({ 'santa-quality': 'high' }), device }), { mode: 'high', chosen: true });
  assert.deepEqual(readQuality({ storage: memory({ 'santa-quality': 'odd' }), device }), { mode: 'low', chosen: false });
  assert.equal(readQuality({ storage: { getItem() { throw new Error('막힘'); } }, device }).mode, 'low');
});

test('저사양은 휴대폰 화면의 점을 줄이고, 원래 밀도를 넘기지는 않는다', () => {
  const phone = { width: 390, height: 844, native: 3 };
  assert.ok(Math.abs(canvasDensity('low', phone) * 390 * 16 / 9 - 960) < 1);
  assert.ok(canvasDensity('high', phone) > 2.7);
  assert.equal(canvasDensity('low', { width: 1366, height: 768, native: 1 }), 1);
  assert.ok(canvasDensity('low', { width: 3840, height: 2160, native: 1 }) >= 0.75);
});

test('게임 화면의 밀도는 창 크기가 바뀌면 따라 바뀐다', () => {
  const page = { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3 };
  limitCanvas('low', page);
  const tall = page.devicePixelRatio;
  page.innerHeight = 320;
  assert.ok(tall < 1.5 && page.devicePixelRatio === 3);
});

test('고사양에서 끊긴 판만 첫 화면에 알리고, 괜찮은 판이 지운다', () => {
  const storage = memory();
  noteRound(true, 'low', storage);
  assert.deepEqual(storage.values, {});
  noteRound(true, 'high', storage);
  assert.equal(storage.values['santa-quality-choppy'], '1');
  noteRound(false, 'high', storage);
  assert.deepEqual(storage.values, {});
  storage.values['santa-quality'] = 'high';
  noteRound(true, 'high', storage);
  assert.deepEqual(storage.values, { 'santa-quality': 'high' });
});
