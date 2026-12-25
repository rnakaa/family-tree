import { type AchievementTier, achievementById, SITTING, titleOf } from '@family-tree/plaza';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import type { PlazaState } from '@/lib/plaza/state';
import { AchievementBadgeIcon } from './achievements/AchievementIcon';
import { headTop } from './avatar/Avatar';
import { textOf } from './ui/ItemIcon';

/**
 * 頭の上の名前札（M3 では吹き出しもここに出す）。
 * 3Dの中に文字を描くと日本語の字形が重いので、ふつうのHTMLを重ねて、
 * 毎フレーム頭の位置へ動かす（React は描き直さず、style だけを書き換える）。
 */
export class LabelRegistry {
  readonly elements = new Map<string, HTMLElement>();
  set(id: string, element: HTMLElement | null): void {
    if (element) this.elements.set(id, element);
    else this.elements.delete(id);
  }
}

/** 称号（`実績のid:段階`）を、画面の言語の文に。 */
function titleText(key: string | null | undefined): string | null {
  if (!key) return null;
  const [id, tier] = key.split(':');
  const text = id && tier ? titleOf(id, tier as AchievementTier) : null;
  return text ? textOf(text) : null;
}

export function LabelLayer({ state, registry }: { state: PlazaState; registry: LabelRegistry }) {
  useSyncExternalStore(state.subscribe, state.getVersion);
  return (
    <div
      className="plaza-labels pointer-events-none absolute inset-0 z-[5] overflow-hidden"
      aria-hidden
    >
      {state.list().map((player) => (
        <div
          key={player.id}
          ref={(element) => registry.set(player.id, element)}
          className="plaza-label"
          data-player={player.id}
          style={{ opacity: 0 }}
        >
          {player.bubble && (
            <div key={player.bubble} className="plaza-bubble" data-testid="plaza-bubble">
              {player.bubble}
            </div>
          )}
          {/* 名札の称号と、飾った実績（#29）。 */}
          {titleText(player.title) && (
            <div className="plaza-title" data-testid="plaza-title">
              {titleText(player.title)}
            </div>
          )}
          <div className={player.id === state.selfId ? 'plaza-tag plaza-tag--self' : 'plaza-tag'}>
            {player.badges?.map((badge) => {
              const achievement = achievementById(badge.id);
              return achievement ? (
                <AchievementBadgeIcon
                  key={badge.id}
                  icon={achievement.icon}
                  tier={badge.tier}
                  size={16}
                />
              ) : null;
            })}
            {player.name}
          </div>
          {/* 連れて歩いているペットの名前（#44）。 */}
          {player.pet?.name && (
            <div className="plaza-pet-name" data-testid="plaza-pet-name" translate="no">
              🐾 {player.pet.name}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Canvas の中から、名前札を頭の位置へ動かす。 */
export function LabelProjector({
  state,
  registry,
}: {
  state: PlazaState;
  registry: LabelRegistry;
}) {
  const { camera, size } = useThree();
  const point = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    for (const [id, element] of registry.elements) {
      const pose = state.poses.get(id);
      const player = state.players.get(id);
      if (!pose || !player) {
        element.style.opacity = '0';
        continue;
      }
      point.set(pose.x, pose.y + headTop(player.avatar) + 0.12 + pose.lift, pose.z);
      const distance = camera.position.distanceTo(point);
      point.project(camera);
      const behind = point.z > 1;
      const x = (point.x * 0.5 + 0.5) * size.width;
      const y = (-point.y * 0.5 + 0.5) * size.height;
      const scale = THREE.MathUtils.clamp(12 / distance, 0.5, 1.15);
      const far = distance > 60;
      element.style.opacity =
        behind || far ? '0' : distance > 40 ? String((60 - distance) / 20) : '1';
      element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      element.style.zIndex = String(10000 - Math.round(distance * 10));
      // ベンチに座っているか（#39、E2E がほかの人の画面で確かめる）。
      const sitting = pose.mode === SITTING ? 'true' : 'false';
      if (element.dataset.sitting !== sitting) element.dataset.sitting = sitting;
    }
  });
  return null;
}
