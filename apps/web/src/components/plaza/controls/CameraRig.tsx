import { resolvePosition } from '@family-tree/plaza';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { PlazaState } from '@/lib/plaza/state';
import { damp, dampAngle } from '../avatar/motion';

/** カメラの向きと距離。キー操作の向きもこれを基準にする。 */
export interface CameraView {
  yaw: number;
  pitch: number;
  distance: number;
  /** 引いて始めて、寄っていく（入ってきたときの演出）。 */
  wantedDistance: number;
  wantedPitch: number;
}

export function createCameraView(): CameraView {
  return { yaw: 0, pitch: 1.05, distance: 44, wantedDistance: 13, wantedPitch: 0.52 };
}

const MIN_DISTANCE = 5;
const MAX_DISTANCE = 28;
const TAP_SLOP = 7;

/**
 * 自分のアバターを追うカメラ。ドラッグで見回し、ホイールやピンチで寄る。
 * 動かさずに短くタップしたら、そこへ歩いていく。
 */
export function CameraRig({
  state,
  view,
  onTap,
}: {
  state: PlazaState;
  view: CameraView;
  onTap?: () => void;
}) {
  const { camera, gl, raycaster } = useThree();
  const focus = useRef(new THREE.Vector3(0, 1, 6));
  const ground = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);

  useEffect(() => {
    const element = gl.domElement;
    const pointers = new Map<
      number,
      { x: number; y: number; startX: number; startY: number; at: number }
    >();
    let dragged = false;
    let pinch = 0;

    const tapAt = (clientX: number, clientY: number) => {
      const rect = element.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const hit = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(ground, hit)) return;
      state.input.target = resolvePosition(hit.x, hit.z);
      onTap?.();
    };

    const down = (event: PointerEvent) => {
      element.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        at: performance.now(),
      });
      if (pointers.size === 1) dragged = false;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        dragged = true;
      }
    };
    const move = (event: PointerEvent) => {
      const pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const distance = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        if (pinch > 0 && distance > 0) {
          view.wantedDistance = THREE.MathUtils.clamp(
            view.wantedDistance * (pinch / distance),
            MIN_DISTANCE,
            MAX_DISTANCE,
          );
        }
        pinch = distance;
        return;
      }
      if (
        !dragged &&
        Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > TAP_SLOP
      ) {
        dragged = true;
      }
      if (dragged) {
        view.yaw -= dx * 0.0065;
        view.wantedPitch = THREE.MathUtils.clamp(view.wantedPitch + dy * 0.0045, 0.14, 1.2);
      }
    };
    const up = (event: PointerEvent) => {
      const pointer = pointers.get(event.pointerId);
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (!pointer || dragged || pointers.size > 0) return;
      if (performance.now() - pointer.at < 450) tapAt(event.clientX, event.clientY);
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      view.wantedDistance = THREE.MathUtils.clamp(
        view.wantedDistance * Math.exp(event.deltaY * 0.0012),
        MIN_DISTANCE,
        MAX_DISTANCE,
      );
    };

    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
      element.removeEventListener('wheel', wheel);
    };
  }, [gl, camera, raycaster, ground, state, view, onTap]);

  const smoothedYaw = useRef(view.yaw);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    if (self) {
      focus.current.x = damp(focus.current.x, self.x, 8, dt);
      focus.current.y = damp(focus.current.y, self.y + 1.0, 8, dt);
      focus.current.z = damp(focus.current.z, self.z, 8, dt);
    }
    view.distance = damp(view.distance, view.wantedDistance, 2.4, dt);
    view.pitch = damp(view.pitch, view.wantedPitch, 3, dt);
    smoothedYaw.current = dampAngle(smoothedYaw.current, view.yaw, 12, dt);
    const horizontal = Math.cos(view.pitch) * view.distance;
    camera.position.set(
      focus.current.x + Math.sin(smoothedYaw.current) * horizontal,
      focus.current.y + Math.sin(view.pitch) * view.distance,
      focus.current.z + Math.cos(smoothedYaw.current) * horizontal,
    );
    camera.lookAt(focus.current);
  });

  return null;
}
