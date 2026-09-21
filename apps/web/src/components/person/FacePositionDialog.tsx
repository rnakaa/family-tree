import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ModalContent } from '@/components/ui/sheet';
import * as m from '@/paraglide/messages.js';

export interface Face {
  /** 切り出す正方形の左上（写真全体を1とした相対座標）。 */
  x: number;
  y: number;
  /** 一辺の長さ（同じく相対）。 */
  size: number;
}

const FRAME = 320;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * 丸いアイコンに使う、顔の位置あわせ（要件 12章「写真の顔タグ」）。
 * 写真の上に丸い窓を出し、指でもマウスでも動かせるようにする。
 */
export function FacePositionDialog({
  open,
  imageUrl,
  initial,
  onCancel,
  onSave,
}: {
  open: boolean;
  imageUrl: string | null;
  initial: Face | null;
  onCancel: () => void;
  onSave: (face: Face) => void;
}) {
  const [face, setFace] = useState<Face>(initial ?? { x: 0.25, y: 0.2, size: 0.5 });
  const [ratio, setRatio] = useState(1);
  const frameRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ pointerId: number; startX: number; startY: number; face: Face } | null>(
    null,
  );

  useEffect(() => {
    if (open) setFace(initial ?? { x: 0.25, y: 0.2, size: 0.5 });
  }, [open, initial]);

  // 写真は枠の幅に合わせて表示する。高さは元の比率から決める。
  const displayHeight = FRAME / ratio;

  const moveTo = useCallback(
    (nextX: number, nextY: number, size: number) => {
      // 丸が写真からはみ出さないようにする。
      const maxX = 1 - size;
      const maxY = 1 - size * ratio > 0 ? 1 - size * ratio : 0;
      setFace({ x: clamp(nextX, 0, maxX), y: clamp(nextY, 0, Math.max(0, maxY)), size });
    },
    [ratio],
  );

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      face,
    };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = dragging.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = (event.clientX - state.startX) / FRAME;
    const dy = (event.clientY - state.startY) / displayHeight;
    moveTo(state.face.x + dx, state.face.y + dy * ratio, state.face.size);
  };

  const onPointerUp = () => {
    dragging.current = null;
  };

  // 丸の見た目の位置。y は相対座標を写真の高さに直して使う。
  const circle = {
    left: face.x * FRAME,
    top: (face.y / ratio) * FRAME,
    size: face.size * FRAME,
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onCancel()}>
      <ModalContent className="w-[min(420px,calc(100vw-2rem))]">
        <Dialog.Title className="serif text-xl text-ink">{m.face_title()}</Dialog.Title>
        <p className="mt-2 text-sm leading-relaxed text-muted">{m.face_lead()}</p>

        <div
          ref={frameRef}
          className="relative mx-auto mt-4 touch-none overflow-hidden rounded-[--radius-card] bg-paper"
          style={{ width: FRAME, height: displayHeight }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {imageUrl && (
            <img
              src={imageUrl}
              alt=""
              draggable={false}
              className="pointer-events-none block w-full select-none"
              onLoad={(event) => {
                const image = event.currentTarget;
                if (image.naturalHeight > 0) setRatio(image.naturalWidth / image.naturalHeight);
              }}
            />
          )}
          {/* 丸の外を暗くして、切り出される範囲を分かりやすくする。 */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: 'rgb(0 0 0 / 0.45)',
              maskImage: `radial-gradient(circle ${circle.size / 2}px at ${circle.left + circle.size / 2}px ${circle.top + circle.size / 2}px, transparent 99%, #000 100%)`,
              WebkitMaskImage: `radial-gradient(circle ${circle.size / 2}px at ${circle.left + circle.size / 2}px ${circle.top + circle.size / 2}px, transparent 99%, #000 100%)`,
            }}
          />
          <div
            className="pointer-events-none absolute rounded-full ring-2 ring-white"
            style={{ left: circle.left, top: circle.top, width: circle.size, height: circle.size }}
          />
        </div>

        <label className="mt-4 flex items-center gap-3 text-sm text-muted">
          {m.face_size()}
          <input
            type="range"
            min={10}
            max={100}
            value={Math.round(face.size * 100)}
            onChange={(event) => {
              const size = Number(event.target.value) / 100;
              // 中心を保ったまま大きさを変える。
              const centerX = face.x + face.size / 2;
              const centerY = face.y + (face.size * ratio) / 2;
              moveTo(centerX - size / 2, centerY - (size * ratio) / 2, size);
            }}
            className="h-1 flex-1 accent-[var(--color-accent)]"
            aria-label={m.face_size()}
          />
        </label>

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {m.cancel()}
          </Button>
          <Button type="button" variant="primary" onClick={() => onSave(face)}>
            {m.face_done()}
          </Button>
        </div>
      </ModalContent>
    </Dialog.Root>
  );
}
