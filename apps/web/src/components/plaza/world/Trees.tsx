import {
  buildings,
  groundHeight,
  onPath,
  portals,
  type Season,
  seededRandom,
  trees,
} from '@family-tree/plaza';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Atmosphere } from '../look/atmosphere';
import { patch } from '../look/surface';
import type { Quality } from '../quality';

type Leaf = 'leaf' | 'blossom' | 'maple' | 'twig' | 'needle';

/** 葉のかたまりの絵。季節ごとに、若葉・桜・もみじ・枯れ枝・針葉を描く。 */
function leafTexture(kind: Leaf): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const random = seededRandom(kind.length * 31 + kind.charCodeAt(0));
  const tone = (from: number, to: number) => {
    const v = Math.round((from + random() * (to - from)) * 255);
    return `rgb(${v},${v},${v})`;
  };
  ctx.lineCap = 'round';
  const at = (radius: number) => {
    const angle = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * radius;
    return [size / 2 + Math.cos(angle) * r, size / 2 + Math.sin(angle) * r, angle] as const;
  };
  if (kind === 'twig') {
    const grow = (x: number, y: number, angle: number, length: number, width: number) => {
      const [nx, ny] = [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
      ctx.strokeStyle = tone(0.55, 0.85);
      ctx.lineWidth = Math.max(2.6, width);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      if (width < 1.3) return;
      for (const turn of [-0.5, 0.42])
        grow(
          nx,
          ny,
          angle + turn + (random() - 0.5) * 0.4,
          length * (0.68 + random() * 0.18),
          width * 0.68,
        );
    };
    for (let i = 0; i < 3; i++) grow(size / 2, size / 2, (i / 3) * Math.PI * 2 + random(), 34, 6);
  } else if (kind === 'needle') {
    for (let i = 0; i < 9; i++) {
      const x = 18 + i * 27;
      ctx.strokeStyle = tone(0.4, 0.6);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(size / 2, 6);
      ctx.quadraticCurveTo((size / 2 + x) / 2, 90, x, 236 - Math.abs(i - 4) * 14);
      ctx.stroke();
      for (let t = 0.12; t < 1; t += 0.035) {
        const px = size / 2 + (x - size / 2) * t * t * 0.6 + (x - size / 2) * t * 0.4;
        const py = 6 + (230 - Math.abs(i - 4) * 14) * t;
        for (const s of [-1, 1]) {
          ctx.strokeStyle = tone(0.55, 1);
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + s * (9 + random() * 8), py + 11 + random() * 6);
          ctx.stroke();
        }
      }
    }
  } else {
    const count = kind === 'blossom' ? 74 : kind === 'maple' ? 62 : 96;
    for (let i = 0; i < count; i++) {
      const [x, y, angle] = at(size * 0.4);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle + (random() - 0.5) * 1.6);
      const s =
        kind === 'leaf'
          ? 15 + random() * 9
          : kind === 'maple'
            ? 15 + random() * 8
            : 11 + random() * 5;
      ctx.fillStyle = tone(0.55 + (i / count) * 0.22, 0.78 + (i / count) * 0.22);
      ctx.beginPath();
      if (kind === 'leaf') {
        ctx.moveTo(0, -s);
        ctx.quadraticCurveTo(s * 0.62, -s * 0.1, 0, s);
        ctx.quadraticCurveTo(-s * 0.62, -s * 0.1, 0, -s);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.16)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(0, s);
        ctx.stroke();
      } else if (kind === 'maple') {
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
          const r = k % 2 ? s * 0.42 : s * (k === 5 ? 0.6 : 1);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.fill();
      } else {
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          ctx.moveTo(0, 0);
          ctx.ellipse(
            Math.cos(a) * s * 0.55,
            Math.sin(a) * s * 0.55,
            s * 0.52,
            s * 0.4,
            a,
            0,
            Math.PI * 2,
          );
        }
        ctx.fill();
        ctx.fillStyle = 'rgba(150,60,70,0.55)';
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.17, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.name = kind;
  return texture;
}

/** 板を1枚足す。法線は、面の向きではなく、茂みの外向き（ふんわりした陰影になる）。 */
class Cards {
  position: number[] = [];
  normal: number[] = [];
  uv: number[] = [];
  color: number[] = [];
  index: number[] = [];
  add(
    at: THREE.Vector3,
    facing: THREE.Vector3,
    roll: number,
    size: number,
    normal: THREE.Vector3,
    shade: number,
    droop = 0,
  ): void {
    const z = facing.clone().normalize();
    const x = new THREE.Vector3(0, 1, 0).cross(z);
    if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
    x.normalize().applyAxisAngle(z, roll);
    const y = z.clone().cross(x);
    const start = this.position.length / 3;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      const p = at
        .clone()
        .addScaledVector(x, (u - 0.5) * size)
        .addScaledVector(y, (v - 0.5 - droop) * size);
      this.position.push(p.x, p.y, p.z);
      const n = normal
        .clone()
        .addScaledVector(x, (u - 0.5) * 0.5)
        .addScaledVector(y, (v - 0.5) * 0.5)
        .normalize();
      this.normal.push(n.x, n.y, n.z);
      this.uv.push(u, v);
      this.color.push(shade, shade, shade);
    }
    this.index.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute(
      'aShade',
      new THREE.Float32BufferAttribute(
        this.color.filter((_, i) => i % 3 === 0),
        1,
      ),
    );
    geometry.setIndex(this.index);
    return geometry;
  }
}

const lobes = [
  [0, 3.05, 0, 1.45],
  [1.05, 2.75, 0.35, 1.0],
  [-0.95, 2.85, -0.45, 1.05],
  [-0.25, 2.6, 1.05, 0.9],
  [0.35, 2.7, -1.1, 0.92],
  [0.2, 3.95, 0.1, 1.0],
] as const;

function broadCrown(cards: number): THREE.BufferGeometry {
  const random = seededRandom(515);
  const out = new Cards();
  const center = new THREE.Vector3(0, 2.8, 0);
  const total = lobes.reduce((sum, lobe) => sum + lobe[3] ** 2, 0);
  for (const [lx, ly, lz, r] of lobes) {
    const count = Math.round((cards * r * r) / total);
    for (let i = 0; i < count; i++) {
      const y = 1 - ((i + 0.5) / count) * 1.75;
      const angle = i * 2.39996 + random();
      const s = Math.sqrt(Math.max(0, 1 - y * y));
      const n = new THREE.Vector3(Math.cos(angle) * s, y, Math.sin(angle) * s);
      const p = new THREE.Vector3(lx, ly, lz).addScaledVector(n, r * (0.78 + random() * 0.24));
      const outward = p.clone().sub(center).normalize().lerp(n, 0.45).normalize();
      const buried = lobes.some(
        ([x, yy, z, q]) => q !== r && Math.hypot(p.x - x, p.y - yy, p.z - z) < q * 0.7,
      );
      if (buried) continue;
      const shade = THREE.MathUtils.clamp(0.5 + (p.y - 2.0) * 0.2 + n.y * 0.14, 0.36, 1);
      const facing = n
        .clone()
        .add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.1));
      out.add(
        p,
        facing,
        random() * 6.28,
        (cards < 120 ? 1.5 : 1.08) * (0.8 + random() * 0.45),
        outward,
        shade,
      );
    }
  }
  return out.build();
}

function conifer(cards: number): THREE.BufferGeometry {
  const random = seededRandom(616);
  const out = new Cards();
  const tiers = 9;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1);
    const y = 1.15 + k * 3.5;
    const r = 1.42 * (1 - k) ** 0.85 + 0.1;
    const count = Math.max(4, Math.round((cards / tiers) * (1.7 - k * 1.4)));
    for (let i = 0; i < count; i++) {
      const angle = ((i + (t % 2) * 0.5 + random() * 0.3) / count) * Math.PI * 2;
      const outDir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const size = r * 0.95 + 0.42;
      const p = new THREE.Vector3(0, y, 0).addScaledVector(outDir, r * 0.5);
      const facing = outDir
        .clone()
        .multiplyScalar(0.62)
        .add(new THREE.Vector3(0, 0.78, 0));
      const normal = outDir
        .clone()
        .multiplyScalar(0.8)
        .add(new THREE.Vector3(0, 0.55, 0))
        .normalize();
      out.add(
        p,
        facing,
        (random() - 0.5) * 0.3,
        size,
        normal,
        0.55 + k * 0.4 + random() * 0.08,
        0.06,
      );
    }
  }
  return out.build();
}

const crowns: Record<Season, { leaf: Leaf; colors: string[]; conifer: string }> = {
  spring: {
    leaf: 'blossom',
    colors: ['#f7c3d3', '#f3adc4', '#fbdce5', '#f5b8cd', '#a5c35f'],
    conifer: '#5b8a55',
  },
  summer: {
    leaf: 'leaf',
    colors: ['#6ea044', '#5b913f', '#86b04d', '#4f8440', '#789f3f'],
    conifer: '#43774f',
  },
  autumn: {
    leaf: 'maple',
    colors: ['#e0642c', '#eba23a', '#cf4630', '#e6bf45', '#d97e33'],
    conifer: '#577a4a',
  },
  winter: { leaf: 'twig', colors: ['#8e7d70', '#9c8b7c', '#7f7066'], conifer: '#4f7a60' },
};

interface Spot {
  x: number;
  y: number;
  z: number;
  scale: [number, number];
  color: THREE.Color;
}

/** 木の茂みと、丘の上の林、広場のまわりの低い茂み。幹は建物と一緒に描く。 */
export function Trees({ air, quality }: { air: Atmosphere; quality: Quality }) {
  const { season } = air;
  const plan = useMemo(() => {
    const look = crowns[season];
    const random = seededRandom(9090);
    const pick = () => new THREE.Color(look.colors[Math.floor(random() * look.colors.length)]);
    const green = new THREE.Color(
      season === 'winter' ? '#7c8c70' : season === 'autumn' ? '#a99a4a' : '#6f9d48',
    );
    const broad: Spot[] = [];
    const pointed: Spot[] = [];
    // 丘の上の林と低い茂みは、葉の数を減らした形で描く。
    const small: Spot[] = [];
    const vary = (color: THREE.Color) =>
      color.offsetHSL((random() - 0.5) * 0.025, 0, (random() - 0.5) * 0.06);
    for (const tree of trees) {
      const spot = { x: tree.x, y: groundHeight(tree.x, tree.z) - 0.08, z: tree.z };
      if (tree.kind === 1)
        pointed.push({
          ...spot,
          scale: [tree.scale, tree.scale * 1.08],
          color: vary(new THREE.Color(look.conifer)),
        });
      else broad.push({ ...spot, scale: [tree.scale * 1.05, tree.scale], color: vary(pick()) });
    }
    // 丘の上の林
    const far = quality === 'high' ? 120 : quality === 'medium' ? 70 : 26;
    for (let i = 0; i < far; i++) {
      const cluster = Math.floor(random() * 13);
      const angle = (cluster / 13) * Math.PI * 2 + (random() - 0.5) * 0.36;
      const r = 82 + random() * 62;
      const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
      const size = 1.2 + random() * 1.1;
      const spot = {
        x,
        y: groundHeight(x, z) - 0.7 * size,
        z,
        scale: [size, size * (0.9 + random() * 0.4)] as [number, number],
      };
      if (random() < 0.45) pointed.push({ ...spot, color: vary(new THREE.Color(look.conifer)) });
      else small.push({ ...spot, color: vary(random() < 0.4 ? pick() : green.clone()) });
    }
    // 低い茂み：歩ける所の外のふちと、建物のうしろ
    const bush = (x: number, z: number, size: number) =>
      small.push({
        x,
        y: groundHeight(x, z) - 1.72 * size,
        z,
        scale: [size * 1.15, size],
        color: vary(green.clone()),
      });
    let guard = 0;
    let placed = 0;
    while (placed < (quality === 'low' ? 14 : 34) && guard++ < 400) {
      const angle = random() * Math.PI * 2;
      const r = 39.5 + random() * 9;
      const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
      if (onPath(x, z, 3)) continue;
      placed++;
      bush(x, z, 0.3 + random() * 0.3);
    }
    for (const spec of [...portals, ...buildings]) {
      const d = Math.hypot(spec.x, spec.z);
      if (d < 13) continue;
      const [ux, uz] = [spec.x / d, spec.z / d];
      for (const [side, back, size] of [
        [1.9, 1.7, 0.36],
        [-2.2, 1.4, 0.3],
        [0.6, 2.5, 0.42],
        [-0.9, 2.6, 0.34],
      ] as const) {
        const wide = spec.id === 'trolley' ? 1.65 : 1;
        bush(
          spec.body.x + ux * back * wide - uz * side * wide,
          spec.body.z + uz * back * wide + ux * side * wide,
          size,
        );
      }
    }
    return { broad, pointed, small, leaf: look.leaf };
  }, [season, quality]);

  const assets = useMemo(() => {
    const dense = quality === 'high' ? 330 : quality === 'medium' ? 200 : 78;
    const material = (texture: THREE.Texture) => {
      const leaves = new THREE.MeshLambertMaterial({
        map: texture,
        alphaTest: texture.name === 'twig' ? 0.26 : 0.42,
        side: THREE.DoubleSide,
      });
      leaves.onBeforeCompile = (shader) => {
        patch(shader, {
          vertexHead: `
attribute float aShade;
varying float vShade;
uniform float uTime;`,
          vertexMove: `
  vShade = aShade;
  vec3 stand = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float high = max(0.0, position.y - 1.6);
  float gust = sin(uTime * 0.9 + stand.x * 0.12 + stand.z * 0.09) * 0.5 + 0.5;
  transformed.x += (gust * 0.05 + 0.012 * sin(uTime * 3.4 + position.y * 5.0 + position.z * 4.0)) * high;
  transformed.y += 0.018 * sin(uTime * 2.7 + position.x * 5.0) * (0.4 + gust);`,
          head: 'varying float vShade;',
          color: `
  float snowy = uSnow * smoothstep(0.35, 0.8, inverseTransformDirection(normalize(vNormal), viewMatrix).y + vShade * 0.35 - 0.2);`,
          occlusion: 'vShade',
          finish: `
  // 日にすける葉：太陽の方を見ると、ふちが明るい。
  vec3 ray = normalize(vWorld - cameraPosition);
  float through = pow(max(dot(ray, uSunDirection), 0.0), 2.5);
  outgoingLight += diffuseColor.rgb * (0.06 + through * 0.55) * uHazeSun * vShade;`,
        });
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <normal_fragment_begin>',
            'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;',
          )
          .replace(
            '#include <color_fragment>',
            '#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 0.98), snowy);',
          );
      };
      leaves.customProgramCacheKey = () => 'plaza-leaves';
      return leaves;
    };
    const textures = [leafTexture(plan.leaf), leafTexture('needle')];
    return {
      broad: broadCrown(plan.leaf === 'twig' ? Math.round(dense * 0.62) : dense),
      small: broadCrown(quality === 'high' ? 130 : 70),
      pointed: conifer(quality === 'low' ? 50 : 96),
      textures,
      broadMaterial: material(textures[0]!),
      pointedMaterial: material(textures[1]!),
    };
  }, [plan.leaf, quality]);
  useEffect(
    () => () => {
      for (const item of [
        assets.broad,
        assets.pointed,
        assets.small,
        ...assets.textures,
        assets.broadMaterial,
        assets.pointedMaterial,
      ])
        item.dispose();
    },
    [assets],
  );

  const broad = useRef<THREE.InstancedMesh>(null);
  const pointed = useRef<THREE.InstancedMesh>(null);
  const small = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const [mesh, spots] of [
      [broad.current, plan.broad],
      [pointed.current, plan.pointed],
      [small.current, plan.small],
    ] as const) {
      if (!mesh) continue;
      spots.forEach((spot, i) => {
        matrix.compose(
          new THREE.Vector3(spot.x, spot.y, spot.z),
          turn.setFromAxisAngle(up, spot.x * 3.1),
          new THREE.Vector3(spot.scale[0], spot.scale[1], spot.scale[0]),
        );
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, spot.color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [plan]);

  return (
    <group>
      <instancedMesh
        key={`b${plan.broad.length}`}
        ref={broad}
        args={[undefined, undefined, plan.broad.length]}
        geometry={assets.broad}
        material={assets.broadMaterial}
        castShadow
      />
      <instancedMesh
        key={`p${plan.pointed.length}`}
        ref={pointed}
        args={[undefined, undefined, plan.pointed.length]}
        geometry={assets.pointed}
        material={assets.pointedMaterial}
        castShadow
      />
      <instancedMesh
        key={`s${plan.small.length}`}
        ref={small}
        args={[undefined, undefined, plan.small.length]}
        geometry={assets.small}
        material={assets.broadMaterial}
        castShadow
      />
    </group>
  );
}
