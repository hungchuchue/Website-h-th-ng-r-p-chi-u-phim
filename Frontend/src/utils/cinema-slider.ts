export function slideIndex(current: number, offset: number, count: number): number {
  if (count < 1) return 0;
  return ((current + offset) % count + count) % count;
}

export function canAutoplay(count: number, hovered: boolean, focused: boolean, hidden: boolean, reducedMotion: boolean): boolean {
  return count > 1 && !hovered && !focused && !hidden && !reducedMotion;
}
