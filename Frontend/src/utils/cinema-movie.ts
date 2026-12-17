import type { Movie, MovieInput } from '../lib/cinema-schemas.ts';

export function changedMovieFields(original: Movie, draft: MovieInput): Partial<MovieInput> | null {
  const patch: Partial<MovieInput> = {};
  if (draft.title !== original.title) patch.title = draft.title;
  if (draft.description !== original.description) patch.description = draft.description;
  if (draft.genres !== original.genres) patch.genres = draft.genres;
  if (draft.director !== original.director) patch.director = draft.director;
  if (draft.duration !== original.duration) patch.duration = draft.duration;
  if (draft.releaseDate !== original.releaseDate) patch.releaseDate = draft.releaseDate;
  if (draft.posterUrl !== original.posterUrl) patch.posterUrl = draft.posterUrl;
  if (draft.trailerUrl !== undefined && draft.trailerUrl !== original.trailerUrl) patch.trailerUrl = draft.trailerUrl;
  if (draft.status !== undefined && draft.status !== original.status) patch.status = draft.status;
  return Object.keys(patch).length ? patch : null;
}
