import type { Season } from '@family-tree/plaza';
import * as THREE from 'three';
import type { PlazaPalette } from '../palette';

export type Mood = 'morning' | 'day' | 'evening' | 'night';

/** 光と空気。時刻（mood）・季節・天気から決める。 */
export interface Atmosphere {
  mood: Mood;
  season: Season;
  /** 太陽（夜は月）のある向き。 */
  sunDirection: THREE.Vector3;
  sunColor: string;
  sunIntensity: number;
  /** 空の色：真上・中ほど・地平線・太陽のまわり。 */
  zenith: string;
  middle: string;
  horizon: string;
  halo: string;
  haloStrength: number;
  cloudLight: string;
  cloudShade: string;
  /** 雲の多さ（0〜1）。 */
  cloudCover: number;
  /** 遠くの山なみ。 */
  ridge: string;
  stars: number;
  /** 地面からの照り返し。 */
  bounce: string;
  /** まわりの空からの光の強さ。 */
  ambient: number;
  /** かすみ：色と、濃さ（1mあたり）。 */
  haze: string;
  hazeDensity: number;
  /** 街灯とランタン、窓の明かり。 */
  lamp: number;
  window: number;
  /** 積もった雪（0〜1）。 */
  snow: number;
  exposure: number;
  /** 色の調子：影と明るい所に足す色、あざやかさ、めりはり。 */
  shadowTint: string;
  lightTint: string;
  saturation: number;
  contrast: number;
  grass: [string, string, string];
  grassTip: string;
}

const direction = (azimuth: number, height: number) => {
  const a = (azimuth / 180) * Math.PI;
  const h = (height / 180) * Math.PI;
  return new THREE.Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h));
};

type Light = Omit<Atmosphere, 'mood' | 'season' | 'snow' | 'grass' | 'grassTip'>;

/** 太陽は、いつも見る向き（北向き）の左手前から差し、物の右奥へ影が伸びる。夕日は奥の空に沈む。 */
const moods: Record<Mood, Light> = {
  morning: {
    sunDirection: direction(62, 24),
    sunColor: '#ffd9ad',
    sunIntensity: 3.6,
    zenith: '#5d9bd0',
    middle: '#a3cbe2',
    horizon: '#ffe3c4',
    halo: '#ffd29c',
    haloStrength: 0.9,
    cloudLight: '#fff3e2',
    cloudShade: '#c5b9c9',
    cloudCover: 0.5,
    ridge: '#a9bfcc',
    stars: 0,
    bounce: '#8f9a64',
    ambient: 0.8,
    haze: '#e9e0d2',
    hazeDensity: 0.0085,
    lamp: 0.12,
    window: 0.7,
    exposure: 1.02,
    shadowTint: '#7d8fbd',
    lightTint: '#ffe2bd',
    saturation: 1.08,
    contrast: 1.04,
  },
  day: {
    sunDirection: direction(-52, 47),
    sunColor: '#ffe9c4',
    sunIntensity: 4.7,
    zenith: '#2f7fce',
    middle: '#79b7e2',
    horizon: '#e2ecea',
    halo: '#fff3d6',
    haloStrength: 0.5,
    cloudLight: '#ffffff',
    cloudShade: '#a9bdd4',
    cloudCover: 0.46,
    ridge: '#86a9bf',
    stars: 0,
    bounce: '#c4b98c',
    ambient: 0.92,
    haze: '#d3e2e6',
    hazeDensity: 0.0036,
    lamp: 0,
    window: 0.32,
    exposure: 0.98,
    shadowTint: '#8d9bbd',
    lightTint: '#fff0d2',
    saturation: 1.1,
    contrast: 1.06,
  },
  evening: {
    sunDirection: direction(-142, 13),
    sunColor: '#ffa765',
    sunIntensity: 3.7,
    zenith: '#3d4f8f',
    middle: '#a47ba6',
    horizon: '#ffb37a',
    halo: '#ff9350',
    haloStrength: 1.5,
    cloudLight: '#ffc59a',
    cloudShade: '#7d6590',
    cloudCover: 0.55,
    ridge: '#8c6f8e',
    stars: 0.12,
    bounce: '#8d8272',
    ambient: 0.85,
    haze: '#dba596',
    hazeDensity: 0.0052,
    lamp: 0.85,
    window: 1.1,
    exposure: 1.06,
    shadowTint: '#7470b4',
    lightTint: '#ffe0bd',
    saturation: 1.1,
    contrast: 1.05,
  },
  night: {
    sunDirection: direction(-28, 42),
    sunColor: '#a9bdec',
    sunIntensity: 0.95,
    zenith: '#0a1430',
    middle: '#182a55',
    horizon: '#33487a',
    halo: '#b9ccf2',
    haloStrength: 0.22,
    cloudLight: '#5a6c9c',
    cloudShade: '#1c2a50',
    cloudCover: 0.42,
    ridge: '#1c2c52',
    stars: 1,
    bounce: '#1d2a3c',
    ambient: 1.15,
    haze: '#2b3d6c',
    hazeDensity: 0.0062,
    lamp: 2.1,
    window: 1.7,
    exposure: 1.3,
    shadowTint: '#6f86d6',
    lightTint: '#ffdca8',
    saturation: 1.06,
    contrast: 1.03,
  },
};

const grasses: Record<Season, { grass: [string, string, string]; tip: string }> = {
  spring: { grass: ['#93ae50', '#aabf60', '#799a46'], tip: '#d2df8a' },
  summer: { grass: ['#84a03f', '#9fb350', '#6b8c39'], tip: '#c6d774' },
  autumn: { grass: ['#a08e44', '#b99c4c', '#7f8343'], tip: '#e2c574' },
  winter: { grass: ['#8d9468', '#a09f74', '#767f5c'], tip: '#c9c59a' },
};

const mixed = (a: string, b: string, t: number) =>
  `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

export function atmosphereOf(palette: PlazaPalette): Atmosphere {
  const mood = palette.mood ?? (palette.night ? 'night' : 'day');
  const season = palette.season ?? 'spring';
  const base = moods[mood];
  const result: Atmosphere = {
    ...base,
    mood,
    season,
    snow: season === 'winter' ? 1 : 0,
    grass: grasses[season].grass,
    grassTip: grasses[season].tip,
  };
  if (season === 'winter') {
    // 雪の照り返しで、影が明るい。空は、うすい水色。
    result.bounce = mixed(base.bounce, mood === 'night' ? '#4a5d8c' : '#dbe6f2', 0.75);
    result.zenith = mixed(base.zenith, mood === 'night' ? '#141f42' : '#7fa9d0', 0.4);
    // 雪は白いので、明るさを抑えて、日なたと日かげの差（青い影）を残す。
    result.sunIntensity *= mood === 'night' ? 1 : 0.6;
    result.ambient *= mood === 'night' ? 0.9 : 0.72;
    result.lightTint = mixed(base.lightTint, '#ffffff', 0.6);
    result.contrast *= 1.05;
    result.saturation *= 1.04;
  }
  if (season === 'autumn' && mood === 'day') {
    result.sunColor = '#ffe3ba';
    result.haze = '#e2ddcb';
    result.horizon = '#ece6d6';
  }
  if (season === 'spring' && mood === 'day') {
    result.haze = '#e3e4e2';
    result.horizon = '#eceae6';
  }
  if (palette.overcast) {
    const dim = mood === 'night' ? 0.5 : 0.22;
    result.sunIntensity *= dim;
    result.cloudCover = 0.95;
    if (mood !== 'night') {
      result.zenith = mixed(base.zenith, '#8b98a8', 0.8);
      result.middle = mixed(base.middle, '#a9b4bf', 0.8);
      result.horizon = mixed(base.horizon, '#c9d0d6', 0.75);
      result.cloudLight = mixed(base.cloudLight, '#cdd4db', 0.7);
      result.cloudShade = mixed(base.cloudShade, '#8893a2', 0.7);
      result.haze = mixed(base.haze, '#bcc6cf', 0.75);
      result.ambient = 1.15;
    }
    result.haloStrength *= 0.2;
    result.stars = 0;
    result.hazeDensity *= 1.9;
    result.lamp = Math.max(result.lamp, 0.45);
    result.window = Math.max(result.window, 0.9);
    result.saturation *= 0.93;
  }
  return result;
}
