import * as THREE from 'three';

/**
 * ひろばの色。昼はやわらかい春の昼下がり、暗いテーマでは街灯がともる夜にする。
 * 季節の飾り（M9）はここに足していく。
 */
export interface PlazaPalette {
  night: boolean;
  skyTop: string;
  skyHorizon: string;
  sun: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunIntensity: number;
  grass: [string, string, string];
  grassTip: string;
  stone: [string, string, string];
  path: string;
  water: string;
  flowers: string[];
  treeLeaves: string[];
  trunk: string;
  lampGlow: number;
}

export function plazaPalette(night: boolean): PlazaPalette {
  if (night) {
    return {
      night,
      skyTop: '#101a3a',
      skyHorizon: '#3b3f6e',
      sun: '#f4f1d0',
      fog: '#2b3160',
      fogNear: 40,
      fogFar: 170,
      hemiSky: '#7f8fd0',
      hemiGround: '#28324a',
      hemiIntensity: 0.9,
      sunIntensity: 0.55,
      grass: ['#2f5a45', '#386a4c', '#2a4f3f'],
      grassTip: '#4f8a63',
      stone: ['#8d8ca6', '#7d7c97', '#a09fb8'],
      path: '#8a8698',
      water: '#6fa3d8',
      flowers: ['#f7a8c9', '#f6d77c', '#b7a6f2', '#ffffff', '#8fd4e8', '#f29b8f'],
      treeLeaves: ['#2f6a4f', '#3a7a58', '#6c5a8a'],
      trunk: '#5b4636',
      lampGlow: 1,
    };
  }
  return {
    night,
    skyTop: '#7fbff0',
    skyHorizon: '#fdeede',
    sun: '#fff6d8',
    fog: '#f3ecdf',
    fogNear: 55,
    fogFar: 210,
    hemiSky: '#dcefff',
    hemiGround: '#c4d99a',
    hemiIntensity: 1.25,
    sunIntensity: 1.35,
    grass: ['#8ccf6e', '#9ddb7a', '#7cbf64'],
    grassTip: '#c2ec8f',
    stone: ['#ece3d3', '#e2d6c2', '#f4ede1'],
    path: '#e7dcc8',
    water: '#8fd3f4',
    flowers: ['#ff9ec4', '#ffd66e', '#c7a6ff', '#ffffff', '#8fdcf2', '#ff8f7a', '#ffc2e0'],
    treeLeaves: ['#6fbf5f', '#86cf6a', '#ffb7d0'],
    trunk: '#9a7657',
    lampGlow: 0.15,
  };
}

let toonGradient: THREE.DataTexture | null = null;

/** アニメ調の3段の陰影（トゥーン）。 */
export function toonRamp(): THREE.DataTexture {
  if (toonGradient) return toonGradient;
  const data = new Uint8Array([196, 196, 196, 255, 228, 228, 228, 255, 255, 255, 255, 255]);
  toonGradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  toonGradient.minFilter = THREE.NearestFilter;
  toonGradient.magFilter = THREE.NearestFilter;
  toonGradient.generateMipmaps = false;
  toonGradient.needsUpdate = true;
  return toonGradient;
}

export function toon(color: string, extra: THREE.MeshToonMaterialParameters = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(), ...extra });
}
