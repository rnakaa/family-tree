import type { Season } from '@family-tree/plaza';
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
  /** ひろばの光と空気（look/atmosphere.ts）を決める、時刻・季節・天気。 */
  mood?: 'morning' | 'day' | 'evening' | 'night';
  season?: Season;
  overcast?: boolean;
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

/**
 * 季節の色（rnakaa/family-tree#10）。春は桜、夏は濃い緑、秋はもみじとイチョウ、冬は雪。
 */
export function seasonalPalette(plain: PlazaPalette, season: Season): PlazaPalette {
  const base = { ...plain, season };
  const night = base.night;
  switch (season) {
    case 'spring':
      return {
        ...base,
        treeLeaves: night ? ['#b98aa8', '#a97a98', '#2f6a4f'] : ['#ffc4dc', '#ffb0cd', '#ffd9e8'],
      };
    case 'summer':
      return {
        ...base,
        skyTop: night ? base.skyTop : '#5fb0f0',
        grass: night ? base.grass : ['#6fc255', '#7fd062', '#5fb04a'],
        grassTip: night ? base.grassTip : '#b4ea7a',
        flowers: ['#ffd23f', '#ff7b54', '#4dabf7', '#ffffff', '#ff5fa2', '#9b7bff'],
        treeLeaves: night ? ['#2a6040', '#326e48', '#2f5a45'] : ['#3f9a4a', '#4fae55', '#62c060'],
      };
    case 'autumn':
      return {
        ...base,
        skyHorizon: night ? base.skyHorizon : '#fde2c6',
        grass: night ? ['#4a5236', '#56603c', '#44492f'] : ['#a9b957', '#bcc261', '#c9b25a'],
        grassTip: night ? '#6f7a4c' : '#e6c97a',
        flowers: ['#f29a3a', '#e8573a', '#ff8fb8', '#fff3c4', '#c77dff'],
        treeLeaves: night ? ['#8a3a2a', '#9a6a2a', '#a08a2a'] : ['#e8573a', '#f29a3a', '#f3c93f'],
      };
    case 'winter':
      return {
        ...base,
        skyTop: night ? base.skyTop : '#a9cdee',
        skyHorizon: night ? base.skyHorizon : '#eef4fa',
        fog: night ? base.fog : '#eef2f7',
        hemiGround: night ? base.hemiGround : '#dde7ef',
        grass: night ? ['#8f9cbd', '#8492b5', '#9caac8'] : ['#eef3f8', '#e3ebf3', '#f8fbfd'],
        grassTip: night ? '#b4c0da' : '#ffffff',
        flowers: ['#ffffff', '#e8f1ff', '#ff4d6d', '#dbe7f5'],
        treeLeaves: night ? ['#aab6cf', '#9aa8c4', '#2f5a45'] : ['#eef4f9', '#dce8f1', '#3f7a58'],
      };
  }
}

/**
 * 夕方（日本時間の17時から明け方まで）。明るいテーマでも、空を夕焼けにして街灯をともす。
 * 暗いテーマは、もともと夜なのでそのまま。
 */
export function eveningPalette(base: PlazaPalette): PlazaPalette {
  if (base.night) return base;
  return {
    ...base,
    mood: 'evening',
    skyTop: '#5d6fbf',
    skyHorizon: '#ffc09a',
    sun: '#ffd0a8',
    fog: '#e8c9bf',
    fogNear: 45,
    fogFar: 190,
    hemiSky: '#e4dcef',
    hemiGround: '#8f93a8',
    hemiIntensity: 1.0,
    sunIntensity: 0.85,
    lampGlow: 0.75,
  };
}

/** 朝（日本時間の4時から8時まで）。低い日ざしと、うすいもや。暗いテーマは、夜のまま。 */
export function morningPalette(base: PlazaPalette): PlazaPalette {
  return base.night ? base : { ...base, mood: 'morning' };
}

/**
 * 雨や雪の日（お天気玉、#28）。空を灰色がかった色にして、日ざしを弱め、霧を近くする。
 * 夜（暗いテーマ・夕方）は、もともと暗いので、空の色はそのままにする。
 */
export function overcastPalette(base: PlazaPalette): PlazaPalette {
  const dark = base.night || base.lampGlow > 0.5;
  return {
    ...base,
    overcast: true,
    skyTop: dark ? base.skyTop : '#8f9bac',
    skyHorizon: dark ? base.skyHorizon : '#cdd3da',
    sun: dark ? base.sun : '#e6e9ee',
    fog: dark ? base.fog : '#c6ccd4',
    fogNear: Math.min(base.fogNear, 32),
    fogFar: Math.min(base.fogFar, 150),
    hemiIntensity: base.hemiIntensity * 0.9,
    sunIntensity: base.sunIntensity * 0.55,
  };
}
