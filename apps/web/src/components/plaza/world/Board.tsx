import { buildings } from '@family-tree/plaza';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { soft } from '../look/surface';

/** 貼り紙の色（募集中のトーナメントの数だけ貼る）。 */
const PAPERS = ['#f7ecc4', '#f6cfd6', '#cfe4f1', '#d9ebcb', '#e6d8f3', '#f6dcbd'];
/** 貼り紙の置き場所（掲示板の上の、左上から）。 */
const SPOTS: [number, number, number][] = [
  [-0.42, 1.55, 0.1],
  [0.02, 1.58, -0.06],
  [0.44, 1.53, 0.08],
  [-0.38, 1.13, -0.07],
  [0.08, 1.15, 0.11],
  [0.46, 1.12, -0.09],
];

/** 下の角が少しめくれた紙。 */
function paperGeometry(): THREE.PlaneGeometry {
  const geometry = new THREE.PlaneGeometry(0.36, 0.32, 5, 5);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const [x, y] = [position.getX(i) / 0.18, position.getY(i) / 0.16];
    const curl = Math.max(0, x * 0.5 - y * 0.8 - 0.25);
    position.setZ(i, 0.004 + curl * curl * 0.055 + (1 - y) * 0.003);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** 紙に書かれた、題と数行の文（読む物ではないので、線だけ）。 */
function writing(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 144;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 144, 128);
  ctx.fillStyle = 'rgba(70,52,44,0.78)';
  ctx.fillRect(32, 26, 80, 9);
  ctx.fillStyle = 'rgba(70,52,44,0.36)';
  [104, 96, 100, 58].forEach((width, i) => {
    ctx.fillRect(20, 50 + i * 15, width, 4);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * 噴水のそばの掲示板（#42）の、貼り紙。板と屋根は、建物と一緒に描く。
 * papers は貼ってある紙の数（募集中・開催中のトーナメントの数。0でも、お知らせを1枚）。
 */
export function BoardPapers({ papers }: { papers: number }) {
  const spec = buildings.find((building) => building.id === 'board');
  const assets = useMemo(() => {
    const map = writing();
    return {
      map,
      papers: PAPERS.map((color) => soft(color, { map, side: THREE.DoubleSide, roughness: 0.9 })),
      pin: soft('#c8402f', { roughness: 0.3 }),
      paper: paperGeometry(),
      head: new THREE.SphereGeometry(0.022, 10, 8),
    };
  }, []);
  useEffect(
    () => () => {
      for (const item of [assets.map, assets.pin, assets.paper, assets.head, ...assets.papers])
        item.dispose();
    },
    [assets],
  );
  if (!spec) return null;
  const shown = Math.max(1, Math.min(SPOTS.length, papers));
  return (
    <group position={[spec.body.x, 0, spec.body.z]} rotation={[0, spec.rotation, 0]}>
      {SPOTS.slice(0, shown).map(([x, y, tilt], index) => (
        <group key={`${x}-${y}`} position={[x, y, 0.04]} rotation={[0, 0, tilt]}>
          <mesh
            geometry={assets.paper}
            material={assets.papers[index % PAPERS.length]}
            receiveShadow
          />
          <mesh geometry={assets.head} material={assets.pin} position={[0, 0.13, 0.02]} />
        </group>
      ))}
    </group>
  );
}
