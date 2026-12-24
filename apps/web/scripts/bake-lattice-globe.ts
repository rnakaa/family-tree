/**
 * 扉の演出の地球（src/components/lights/globe.png）を焼く。
 *
 *   pnpm --filter @family-tree/web exec tsx scripts/bake-lattice-globe.ts
 *
 * 赤 = 陸（Natural Earth 1:110m、パブリックドメイン）、緑 = 街の灯り。
 * 灯りは、下に並べた街の位置に、ぼけた点を置いて作る（写真や観測データは使わない）。
 * 電球の格子に映すだけなので、360×180 の小さな絵で足りる。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import type { MultiPolygon, Polygon } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';

const out = fileURLToPath(new URL('../src/components/lights/globe.png', import.meta.url));
const topology = JSON.parse(
  readFileSync(createRequire(import.meta.url).resolve('world-atlas/land-110m.json'), 'utf8'),
) as Topology;
const land = feature(topology, topology.objects.land as GeometryCollection);
const rings = land.features.flatMap(({ geometry }) => {
  const shape = geometry as Polygon | MultiPolygon;
  return shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates;
});

/** 街の位置（経度・緯度・明るさ）。 */
// biome-ignore format: 1行に並べたほうが読みやすい
const cities: [number, number, number][] = [
  [139.7, 35.7, 1], [135.5, 34.7, 0.9], [136.9, 35.2, 0.7], [130.4, 33.6, 0.6], [141.3, 43, 0.6], [140.9, 38.3, 0.5],
  [127, 37.5, 0.9], [129, 35.2, 0.6], [121.5, 31.2, 1], [116.4, 39.9, 0.9], [113.3, 23.1, 1], [114.1, 22.4, 0.8],
  [104, 30.6, 0.6], [108.9, 34.3, 0.5], [121.5, 25, 0.7], [121, 14.6, 0.7], [106.8, -6.2, 0.8], [103.8, 1.3, 0.8],
  [100.5, 13.8, 0.8], [106.7, 10.8, 0.6], [77.2, 28.6, 1], [72.9, 19, 0.9], [88.4, 22.6, 0.8], [77.6, 13, 0.7],
  [67, 24.9, 0.7], [51.4, 35.7, 0.7], [55.3, 25.2, 0.7], [44.4, 33.3, 0.6], [31.2, 30, 0.9], [29, 41, 0.9],
  [37.6, 55.8, 1], [30.3, 59.9, 0.8], [49.1, 55.8, 0.5], [60.6, 56.8, 0.6], [73.4, 55, 0.5], [82.9, 55, 0.6],
  [92.9, 56, 0.5], [104.3, 52.3, 0.5], [135.1, 48.5, 0.4], [131.9, 43.1, 0.6], [142.7, 47, 0.3], [129.7, 62, 0.35],
  [30.5, 50.4, 0.6], [21, 52.2, 0.7], [13.4, 52.5, 0.8], [2.35, 48.9, 1], [-0.1, 51.5, 1], [4.9, 52.4, 0.8],
  [7, 51.4, 0.8], [9.2, 45.5, 0.8], [12.5, 41.9, 0.7], [-3.7, 40.4, 0.8], [2.2, 41.4, 0.7], [-9.1, 38.7, 0.5],
  [16.4, 48.2, 0.6], [19, 47.5, 0.6], [23.7, 38, 0.6], [18.1, 59.3, 0.6], [24.9, 60.2, 0.5], [10.8, 59.9, 0.5],
  [76.9, 43.2, 0.5], [69.2, 41.3, 0.5], [3.4, 6.5, 0.8], [36.8, -1.3, 0.5], [28, -26.2, 0.8], [18.4, -33.9, 0.5],
  [-7.6, 33.6, 0.5], [38.7, 9, 0.4], [15.3, -4.3, 0.5], [151.2, -33.9, 0.8], [145, -37.8, 0.7], [153, -27.5, 0.5],
  [115.9, -32, 0.5], [174.8, -36.8, 0.4], [-74, 40.7, 1], [-77, 38.9, 0.8], [-87.6, 41.9, 0.9], [-118.2, 34, 1],
  [-122.4, 37.8, 0.8], [-95.4, 29.8, 0.8], [-96.8, 32.8, 0.8], [-84.4, 33.7, 0.7], [-80.2, 25.8, 0.7], [-79.4, 43.7, 0.7],
  [-73.6, 45.5, 0.6], [-123.1, 49.3, 0.5], [-104.9, 39.7, 0.5], [-122.3, 47.6, 0.6], [-99.1, 19.4, 1], [-74.1, 4.7, 0.7],
  [-77, -12, 0.7], [-46.6, -23.5, 1], [-43.2, -22.9, 0.8], [-58.4, -34.6, 0.9], [-70.7, -33.4, 0.7], [-38.5, -12.9, 0.5],
];

const browser = await chromium.launch();
const page = await browser.newPage();
const base64 = await page.evaluate(
  ([shapes, places]) => {
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 180;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 360, 180);
    ctx.fillStyle = '#f00';
    for (const polygon of shapes) {
      ctx.beginPath();
      for (const ring of polygon) {
        for (const [i, [lng, lat]] of ring.entries()) {
          if (i === 0) ctx.moveTo(lng! + 180, 90 - lat!);
          else ctx.lineTo(lng! + 180, 90 - lat!);
        }
        ctx.closePath();
      }
      ctx.fill('evenodd');
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const [lng, lat, glow] of places) {
      const x = lng + 180;
      const y = 90 - lat;
      const wide = 1 / Math.cos((lat * Math.PI) / 180);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(wide, 1);
      const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 4.2);
      light.addColorStop(0, `rgb(0 ${Math.round(255 * glow)} 0)`);
      light.addColorStop(0.35, `rgb(0 ${Math.round(120 * glow)} 0)`);
      light.addColorStop(1, 'rgb(0 0 0)');
      ctx.fillStyle = light;
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    }
    return canvas.toDataURL('image/png').split(',')[1]!;
  },
  [rings, cities] as const,
);
await browser.close();
writeFileSync(out, Buffer.from(base64, 'base64'));
console.log(`${out}  ${Math.round(Buffer.from(base64, 'base64').length / 1024)}KB`);
