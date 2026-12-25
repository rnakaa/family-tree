import type { BuildingId, PortalId } from '@family-tree/plaza';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import * as m from '@/paraglide/messages.js';
import { soft } from '../look/surface';
import type { WorldAssets } from '../look/world';

const names: Record<PortalId | BuildingId, () => string> = {
  checkers: () => m.game_checkers(),
  chess: () => m.game_chess(),
  trolley: () => m.game_trolley(),
  garden: () => m.place_garden(),
  'deep-line': () => m.game_deep_line(),
  subdive: () => m.game_subdive(),
  store: () => m.store_sign(),
  board: () => m.board_name(),
};

const WIDTH = 512;
const HEIGHT = 128;

/** 板に彫った文字。暗い板には金を、明るい板には墨をさす。 */
function lettering(text: string, gilt: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const draw = () => {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = 82;
    do {
      ctx.font = `700 ${size}px "Noto Serif JP", "Noto Serif", "Hiragino Mincho ProN", Georgia, serif`;
      size -= 3;
    } while (ctx.measureText(text).width > WIDTH * 0.9 && size > 26);
    const y = HEIGHT / 2 + size * 0.05;
    // 彫りの影（上）と、下のふちに当たる光。
    ctx.fillStyle = 'rgba(28,14,6,0.9)';
    ctx.fillText(text, WIDTH / 2, y - 2.5);
    ctx.fillStyle = 'rgba(255,240,205,0.55)';
    ctx.fillText(text, WIDTH / 2, y + 2.5);
    if (gilt) {
      const gold = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
      gold.addColorStop(0, '#f8dfa2');
      gold.addColorStop(0.55, '#eec06a');
      gold.addColorStop(1, '#fbe9bd');
      ctx.fillStyle = gold;
    } else {
      ctx.fillStyle = '#4a2c1a';
    }
    ctx.fillText(text, WIDTH / 2, y);
    texture.needsUpdate = true;
  };
  draw();
  // 書体の読み込みが終わったら描き直す。
  void document.fonts?.ready.then(draw);
  return texture;
}

function Sign({
  text,
  gilt,
  matrix,
  width,
  lit,
}: {
  text: string;
  gilt: boolean;
  matrix: THREE.Matrix4;
  width: number;
  lit: number;
}) {
  const material = useMemo(() => {
    const map = lettering(text, gilt);
    // 夜は、看板の上の小さな灯りに照らされて、字が浮かぶ。
    const face = soft('#ffffff', {
      map,
      transparent: true,
      depthWrite: false,
      roughness: 0.45,
      emissive: '#ffcf86',
      emissiveIntensity: gilt ? 0.05 + lit * 0.42 : 0,
    });
    face.emissiveMap = map;
    face.polygonOffset = true;
    face.polygonOffsetFactor = -2;
    face.polygonOffsetUnits = -2;
    return face;
  }, [text, gilt, lit]);
  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
    },
    [material],
  );
  return (
    <group matrix={matrix} matrixAutoUpdate={false}>
      <mesh material={material} position={[0, 0, 0.012]} renderOrder={2}>
        <planeGeometry args={[width, width * (HEIGHT / WIDTH)]} />
      </mesh>
    </group>
  );
}

/** 入口と建物の看板の文字。板は、建物と一緒に形にしてある。 */
export function Signs({ assets, lit }: { assets: WorldAssets; lit: number }) {
  return (
    <group>
      {[...assets.signs].map(([id, sign]) => {
        const name = names[id as PortalId | BuildingId];
        return name && <Sign key={id} text={name()} gilt={id === 'trolley'} {...sign} lit={lit} />;
      })}
    </group>
  );
}
