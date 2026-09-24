import { useFrame } from '@react-three/fiber';
import { createContext, type ReactNode, useContext, useMemo, useRef } from 'react';
import * as THREE from 'three';

const POOL = 96;

interface Puff {
  alive: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
}

type Emit = (x: number, y: number, z: number, strength?: number, count?: number) => void;

const DustContext = createContext<Emit>(() => {});

/** 足元の土ぼこり。ぽふっと出て、ふくらみながら消える。 */
export function useDust(): Emit {
  return useContext(DustContext);
}

export function DustProvider({ children }: { children: ReactNode }) {
  const puffs = useMemo<Puff[]>(
    () =>
      Array.from({ length: POOL }, () => ({
        alive: false,
        age: 0,
        life: 1,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 0,
      })),
    [],
  );
  const cursor = useRef(0);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#fffaf0',
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }),
    [],
  );

  const emit = useMemo<Emit>(
    () =>
      (x, y, z, strength = 1, count = 2) => {
        for (let i = 0; i < count; i++) {
          const puff = puffs[cursor.current]!;
          cursor.current = (cursor.current + 1) % POOL;
          const angle = Math.random() * Math.PI * 2;
          const speed = (0.25 + Math.random() * 0.35) * strength;
          Object.assign(puff, {
            alive: true,
            age: 0,
            life: 0.45 + Math.random() * 0.25,
            x,
            y: y + 0.04,
            z,
            vx: Math.cos(angle) * speed,
            vy: 0.3 + Math.random() * 0.3,
            vz: Math.sin(angle) * speed,
            size: (0.07 + Math.random() * 0.05) * (0.7 + strength * 0.4),
          });
        }
      },
    [puffs],
  );

  useFrame((_, dt) => {
    const instanced = mesh.current;
    if (!instanced) return;
    for (let i = 0; i < POOL; i++) {
      const puff = puffs[i]!;
      if (!puff.alive) {
        dummy.scale.setScalar(0);
      } else {
        puff.age += dt;
        if (puff.age >= puff.life) {
          puff.alive = false;
          dummy.scale.setScalar(0);
        } else {
          const t = puff.age / puff.life;
          puff.x += puff.vx * dt;
          puff.y += puff.vy * dt;
          puff.z += puff.vz * dt;
          puff.vy *= 0.9;
          dummy.position.set(puff.x, puff.y, puff.z);
          dummy.scale.setScalar(puff.size * (1 + t * 1.6) * (1 - t * t));
        }
      }
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);
    }
    instanced.instanceMatrix.needsUpdate = true;
  });

  return (
    <DustContext.Provider value={emit}>
      {children}
      <instancedMesh
        ref={mesh}
        args={[new THREE.SphereGeometry(1, 8, 6), material, POOL]}
        frustumCulled={false}
      />
    </DustContext.Provider>
  );
}
