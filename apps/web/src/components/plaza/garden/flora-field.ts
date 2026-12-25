import * as THREE from 'three';
import type { FloraInstance, FloraKey, FloraShapes } from './flora';
import type { BedEvent } from './layout';

/**
 * 花・草を、形ごとに1回で描く入れ物（#45）。ふだんの揺れは GPU が作るので、ここで書き換えるのは、
 * 花が開く・しおれる・起きる・のびるあいだの、その花壇の分だけ。
 */

interface Batch {
  mesh: THREE.InstancedMesh;
  capacity: number;
  items: FloraInstance[];
  base: THREE.InstancedBufferAttribute;
  tip: THREE.InstancedBufferAttribute;
  center: THREE.InstancedBufferAttribute;
  state: THREE.InstancedBufferAttribute;
}

/** 花壇ごとの、いまの開き具合としおれ具合（目標へ、なめらかに近づける）。 */
interface Live {
  open: number;
  droop: number;
  /** 手前の列の花が、選んだ花壇をかくさないよう、低くなっている量。 */
  duck: number;
}

const matrix = new THREE.Matrix4();
const place = new THREE.Vector3();
const turn = new THREE.Quaternion();
const euler = new THREE.Euler();
const size = new THREE.Vector3();

export class FloraField {
  readonly group = new THREE.Group();
  private readonly batches = new Map<FloraKey, Batch>();
  private readonly live = new Map<string, Live>();
  private readonly beds = new Map<string, { batch: Batch; index: number }[]>();

  private all: readonly FloraInstance[] = [];
  /** いま描いているまとまり（null なら全部）。 */
  private shown: ReadonlySet<string> | null = null;

  constructor(
    private readonly shapes: FloraShapes,
    private readonly material: THREE.Material,
    private readonly shadows: boolean,
  ) {}

  set(instances: readonly FloraInstance[]): void {
    this.all = instances;
    this.fill();
  }

  /** 画面に入っているまとまりだけを描く。変わったときだけ詰め直し、true を返す。 */
  show(areas: ReadonlySet<string>): boolean {
    const old = this.shown;
    if (old && old.size === areas.size && [...areas].every((area) => old.has(area))) return false;
    this.shown = new Set(areas);
    this.fill();
    return true;
  }

  private fill(): void {
    const instances = this.shown
      ? this.all.filter((instance) => this.shown!.has(instance.area))
      : this.all;
    const byKey = new Map<FloraKey, FloraInstance[]>();
    for (const instance of instances) {
      const list = byKey.get(instance.key);
      if (list) list.push(instance);
      else byKey.set(instance.key, [instance]);
    }
    this.beds.clear();
    const present = new Set<string>();
    for (const instance of this.all) {
      if (!instance.bed || present.has(instance.bed)) continue;
      present.add(instance.bed);
      if (!this.live.has(instance.bed)) {
        this.live.set(instance.bed, {
          open: instance.open,
          droop: instance.droop,
          duck: 0,
        });
      }
    }
    for (const bed of this.live.keys()) if (!present.has(bed)) this.live.delete(bed);
    for (const [key, batch] of this.batches) {
      if (!byKey.has(key)) {
        batch.items = [];
        batch.mesh.count = 0;
        batch.mesh.visible = false;
      }
    }
    for (const [key, items] of byKey) {
      const batch = this.batch(key, items.length);
      batch.items = items;
      batch.mesh.count = items.length;
      batch.mesh.visible = true;
      items.forEach((item, index) => {
        this.pose(batch, index, item, 1);
        batch.base.setXYZ(index, item.base.r, item.base.g, item.base.b);
        batch.tip.setXYZ(index, item.tip.r, item.tip.g, item.tip.b);
        batch.center.setXYZ(index, item.center.r, item.center.g, item.center.b);
        this.state(batch, index, item);
        if (item.bed) {
          const list = this.beds.get(item.bed);
          if (list) list.push({ batch, index });
          else this.beds.set(item.bed, [{ batch, index }]);
        }
      });
      for (const attribute of [batch.base, batch.tip, batch.center, batch.state]) {
        attribute.needsUpdate = true;
      }
      batch.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** 動いている花壇の花だけを書き換える。影を描き直すべきなら true。low は、低くする花壇。 */
  update(
    delta: number,
    events: ReadonlyMap<string, BedEvent>,
    now: number,
    low: ReadonlySet<string>,
  ): boolean {
    let moved = false;
    for (const [bed, refs] of this.beds) {
      const live = this.live.get(bed);
      const first = refs[0];
      if (!live || !first) continue;
      const target = first.batch.items[first.index]!;
      const event = events.get(bed);
      const age = event ? (now - event.at) / 1000 : Number.POSITIVE_INFINITY;
      const growing = age >= 0 && age < 1.3 && event?.kind !== 'water' && event?.kind !== 'wake';
      const duck = low.has(bed) ? 1 : 0;
      const settled =
        Math.abs(live.open - target.open) < 0.01 &&
        Math.abs(live.droop - target.droop) < 0.01 &&
        Math.abs(live.duck - duck) < 0.004;
      if (settled && !growing) continue;
      moved = true;
      const ease = (speed: number) => 1 - Math.exp(-delta * speed);
      live.open += (target.open - live.open) * ease(1.5);
      live.droop += (target.droop - live.droop) * ease(1.7);
      live.duck += (duck - live.duck) * ease(6);
      refs.forEach(({ batch, index }, order) => {
        const item = batch.items[index]!;
        this.state(batch, index, item);
        batch.state.needsUpdate = true;
        // 1本ずつ少し遅れて、縮んだところから、ぽんと伸びる。
        const t = Math.max(0, Math.min(1, (age - order * 0.025) / 0.85));
        const spring = growing ? 1 - Math.exp(-5.5 * t) * Math.cos(t * 9) * 0.45 : 1;
        this.pose(batch, index, item, spring);
        batch.mesh.instanceMatrix.needsUpdate = true;
      });
    }
    return moved;
  }

  private pose(batch: Batch, index: number, item: FloraInstance, spring: number): void {
    place.set(item.x, item.y, item.z);
    turn.setFromEuler(euler.set(item.pitch, item.yaw, item.roll, 'YXZ'));
    const live = item.bed ? this.live.get(item.bed) : undefined;
    const scale = item.scale * (1 - (live?.duck ?? 0) * 0.985);
    size.set(scale * (0.5 + spring * 0.5), scale * spring, scale * (0.5 + spring * 0.5));
    batch.mesh.setMatrixAt(index, matrix.compose(place, turn, size));
  }

  private state(batch: Batch, index: number, item: FloraInstance): void {
    const live = item.bed ? this.live.get(item.bed) : undefined;
    batch.state.setXYZW(
      index,
      item.phase,
      live ? live.droop : item.droop,
      live ? live.open : item.open,
      item.glow,
    );
  }

  private batch(key: FloraKey, count: number): Batch {
    const known = this.batches.get(key);
    if (known && known.capacity >= count) return known;
    if (known) this.drop(known);
    const capacity = Math.ceil(count * 1.4) + 4;
    // 1本ずつの値を足すので、形は複製して持つ（もとの形は FloraShapes が片付ける）。
    const geometry = this.shapes.get(key).clone();
    const attribute = (name: string, width: number) => {
      const made = new THREE.InstancedBufferAttribute(new Float32Array(capacity * width), width);
      geometry.setAttribute(name, made);
      return made;
    };
    const batch: Batch = {
      capacity,
      items: [],
      base: attribute('iBase', 3),
      tip: attribute('iTip', 3),
      center: attribute('iCenter', 3),
      state: attribute('iState', 4),
      mesh: new THREE.InstancedMesh(geometry, this.material, capacity),
    };
    batch.mesh.frustumCulled = false;
    batch.mesh.castShadow = this.shadows && key !== 'tuft';
    batch.mesh.receiveShadow = this.shadows;
    // 押すのは花壇の箱（花の三角形を1枚ずつ調べない）。
    batch.mesh.raycast = () => undefined;
    this.batches.set(key, batch);
    this.group.add(batch.mesh);
    return batch;
  }

  private drop(batch: Batch): void {
    this.group.remove(batch.mesh);
    batch.mesh.geometry.dispose();
    batch.mesh.dispose();
  }

  dispose(): void {
    for (const batch of this.batches.values()) this.drop(batch);
    this.batches.clear();
  }
}
