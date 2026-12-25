/** 質感の絵（assets/surfaces-*.webp）の並び順。scripts/plaza-assets/surfaces.ts と同じにする。 */
export const layers = [
  'plaster',
  'stone',
  'wood',
  'timber',
  'metal',
  'cloth',
  'rock',
  'bark',
  'grass',
  'gravel',
] as const;
export type Layer = (typeof layers)[number];
