import test from 'node:test';
import assert from 'node:assert/strict';
import { canAutoplay, slideIndex } from '../src/utils/cinema-slider.ts';

test('featured movie navigation wraps within real records and handles zero/one records', () => {
  assert.equal(slideIndex(0, -1, 3), 2);
  assert.equal(slideIndex(2, 1, 3), 0);
  assert.equal(slideIndex(1, 1, 3), 2);
  assert.equal(slideIndex(8, 0, 2), 0);
  assert.equal(slideIndex(0, 1, 1), 0);
  assert.equal(slideIndex(0, -1, 0), 0);
});

test('autoplay requires multiple records and pauses for every accessibility/visibility condition', () => {
  assert.equal(canAutoplay(0, false, false, false, false), false);
  assert.equal(canAutoplay(1, false, false, false, false), false);
  assert.equal(canAutoplay(3, false, false, false, false), true);
  for (const values of [[true, false, false, false], [false, true, false, false], [false, false, true, false], [false, false, false, true]]) assert.equal(canAutoplay(3, ...values), false);
});
