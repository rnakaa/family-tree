import { groundHeight } from '@family-tree/plaza';
import { useMemo } from 'react';
import * as THREE from 'three';
import type { PlazaPalette } from '../palette';

const SIZE = 520;

/** なだらかに波打つ緑の地面。色むらで芝生らしく見せる。 */
export function Ground({ palette, segments }: { palette: PlazaPalette; segments: number }) {
  const geometry = useMemo(() => {
    const plane = new THREE.PlaneGeometry(SIZE, SIZE, segments, segments);
    plane.rotateX(-Math.PI / 2);
    const position = plane.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(position.count * 3);
    const shades = palette.grass.map((value) => new THREE.Color(value));
    const color = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      position.setY(i, groundHeight(x, z));
      // ゆるい色むら（なだらかな波を重ねる）。
      const n =
        Math.sin(x * 0.09 + Math.cos(z * 0.07)) * 0.5 +
        Math.sin(z * 0.13 - x * 0.05) * 0.3 +
        Math.sin((x + z) * 0.31) * 0.2;
      const t = n * 0.5 + 0.5;
      color.copy(shades[0]!).lerp(shades[t > 0.5 ? 1 : 2]!, Math.abs(t - 0.5) * 2);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    plane.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    plane.computeVertexNormals();
    return plane;
  }, [palette, segments]);

  return (
    <mesh geometry={geometry} name="ground">
      <meshLambertMaterial vertexColors />
    </mesh>
  );
}
