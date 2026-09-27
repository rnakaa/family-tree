import { useMemo } from 'react';
import * as m from '@/paraglide/messages.js';
import { type PlazaPalette, toon } from '../palette';
import { Sign } from './Portals';

/** 貼り紙の色（募集中のトーナメントの数だけ貼る）。 */
const PAPERS = ['#fff4c9', '#ffd9e1', '#d9f0ff', '#e3f7d8', '#f1e3ff', '#ffe6cc'];
/** 貼り紙の置き場所（掲示板の上の、左上から）。 */
const SPOTS: [number, number, number][] = [
  [-0.42, 1.55, 0.2],
  [0.02, 1.62, -0.12],
  [0.44, 1.52, 0.15],
  [-0.38, 1.12, -0.1],
  [0.08, 1.15, 0.22],
  [0.46, 1.1, -0.18],
];

/**
 * 噴水のそばの掲示板（#42）。トーナメントの募集や組み合わせを貼り出す。
 * papers は貼ってある紙の数（募集中・開催中のトーナメントの数。0でも、お知らせを1枚）。
 */
export function BulletinBoard({ palette, papers }: { palette: PlazaPalette; papers: number }) {
  const assets = useMemo(
    () => ({
      wood: toon('#b07a4a'),
      dark: toon('#7a4f2c'),
      cork: toon('#d9b27c'),
      roof: toon(palette.stone[0]),
      pin: toon('#e0463c'),
      papers: PAPERS.map((color) => toon(color)),
    }),
    [palette],
  );
  const shown = Math.max(1, Math.min(SPOTS.length, papers));
  return (
    <group>
      {[-0.72, 0.72].map((x) => (
        <mesh key={x} material={assets.dark} position={[x, 0.95, 0]}>
          <cylinderGeometry args={[0.06, 0.07, 1.9, 8]} />
        </mesh>
      ))}
      <mesh material={assets.wood} position={[0, 1.35, 0]}>
        <boxGeometry args={[1.56, 0.98, 0.08]} />
      </mesh>
      <mesh material={assets.cork} position={[0, 1.35, 0.045]}>
        <boxGeometry args={[1.4, 0.84, 0.02]} />
      </mesh>
      <mesh material={assets.roof} position={[0, 1.98, 0]} rotation={[-0.25, 0, 0]}>
        <boxGeometry args={[1.8, 0.07, 0.5]} />
      </mesh>
      {SPOTS.slice(0, shown).map(([x, y, tilt], index) => (
        <group key={`${x}-${y}`} position={[x, y, 0.06]} rotation={[0, 0, tilt]}>
          <mesh material={assets.papers[index % assets.papers.length]}>
            <planeGeometry args={[0.36, 0.3]} />
          </mesh>
          <mesh material={assets.pin} position={[0, 0.11, 0.01]}>
            <sphereGeometry args={[0.025, 8, 6]} />
          </mesh>
        </group>
      ))}
      <Sign text={m.board_name()} position={[0, 2.22, 0.06]} width={1.1} />
    </group>
  );
}
