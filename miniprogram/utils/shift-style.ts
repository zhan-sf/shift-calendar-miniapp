const STYLE_COUNT = 8;

export const shiftStyleIndex = (shift: string): number => {
  let hash = 0;
  for (let index = 0; index < shift.length; index += 1) {
    hash = (hash * 31 + shift.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % STYLE_COUNT;
};
