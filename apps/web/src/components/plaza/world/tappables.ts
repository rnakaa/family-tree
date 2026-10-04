import type * as THREE from 'three';

/**
 * ひろばで押せる物（アバター・ベンチ・ペットなど）。押した所の先にあれば、歩かずに、その物の onTap を呼ぶ。
 * 押すかどうかはカメラの係（CameraRig）が、地面より先に確かめる。
 */
export const tappables = new Set<THREE.Object3D>();

export interface Tappable {
  onTap: () => void;
}
