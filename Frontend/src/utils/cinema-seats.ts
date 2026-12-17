export type SeatVisualState = 'free' | 'selected' | 'own' | 'held' | 'sold';
export function seatVisualState(status: 'TRONG' | 'DANG_GIU' | 'DA_BAN', selected: boolean, own: boolean): SeatVisualState {
  if (status === 'DA_BAN') return 'sold';
  if (status === 'DANG_GIU') return own ? 'own' : 'held';
  return selected ? 'selected' : 'free';
}
export const seatStateLabels: Record<SeatVisualState, string> = {
  free: 'Trống', selected: 'Đang chọn', own: 'Giữ của bạn', held: 'Người khác giữ', sold: 'Đã bán',
};
export const seatTypeLabels = { THUONG: 'Thường', VIP: 'VIP', DOI: 'Ghế đôi' };
export function compareSeatRows(a: string, b: string): number {
  const ordinal = (row: string) => [...row].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0);
  return /^[A-Z]+$/.test(a) && /^[A-Z]+$/.test(b) ? ordinal(a) - ordinal(b) : a.localeCompare(b, 'vi', { numeric: true });
}
