import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedMovieFields } from '../src/utils/cinema-movie.ts';

const movie = {
  id: 42,
  title: 'Phim hiện tại',
  description: 'Nội dung phim',
  genres: 'Phiêu lưu',
  director: 'Đạo diễn',
  duration: 120,
  releaseDate: '2026-11-01',
  posterUrl: 'https://example.com/poster.jpg',
  trailerUrl: 'https://example.com/trailer',
  status: 'DANG_CHIEU',
};
const { id, ...draft } = movie;

test('status-only changes exclude duration and all unchanged fields', () => {
  assert.deepEqual(changedMovieFields(movie, { ...draft, status: 'NGUNG_CHIEU' }), { status: 'NGUNG_CHIEU' });
});

test('title-only changes do not trigger the future-showtime duration restriction', () => {
  assert.deepEqual(changedMovieFields(movie, { ...draft, title: 'Tên cập nhật' }), { title: 'Tên cập nhật' });
});

test('an explicitly changed duration is included for backend validation', () => {
  assert.deepEqual(changedMovieFields(movie, { ...draft, duration: 125 }), { duration: 125 });
});

test('unchanged input returns no mutation payload', () => {
  assert.equal(changedMovieFields(movie, { ...draft }), null);
});

test('an explicit trailer removal is preserved but omitted optional fields are unchanged', () => {
  assert.deepEqual(changedMovieFields(movie, { ...draft, trailerUrl: null }), { trailerUrl: null });
  assert.equal(changedMovieFields(movie, { ...draft, trailerUrl: undefined, status: undefined }), null);
});
