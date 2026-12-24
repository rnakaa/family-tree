import * as THREE from 'three';

/**
 * 画面の1点ごとに計算すると重い絵（空・地面）を、入ったときに一度だけ描いて、写真のように使い回す。
 * GPU のない端末（軽い画質）で使う。
 */
export function bakeTexture(
  gl: THREE.WebGLRenderer,
  material: THREE.Material,
  width: number,
  height: number,
  options: THREE.RenderTargetOptions,
): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false, ...options });
  const scene = new THREE.Scene();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  sheet.frustumCulled = false;
  scene.add(sheet);
  const before = gl.getRenderTarget();
  gl.setRenderTarget(target);
  gl.render(scene, new THREE.Camera());
  gl.setRenderTarget(before);
  sheet.geometry.dispose();
  material.dispose();
  return target;
}
