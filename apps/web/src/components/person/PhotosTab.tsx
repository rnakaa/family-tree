import { ImagePlus, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { Spinner } from '@/components/ui/misc';
import type { PersonDetail } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import type { usePhotoManager } from './usePhotoManager';

/** 写真の一覧と追加（要件 6章「プロフィール写真のアップロードと丸型トリミング」）。 */
export function PhotosTab({
  data,
  canEdit,
  photos: manager,
}: {
  data: PersonDetail;
  canEdit: boolean;
  photos: ReturnType<typeof usePhotoManager>;
}) {
  const avatarPhotoId = data.avatar?.photoId ?? null;

  return (
    <div className="flex flex-col gap-4">
      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={manager.uploading}
            onClick={manager.pick}
          >
            {manager.uploading ? (
              <Spinner className="size-4" />
            ) : (
              <ImagePlus className="size-4" aria-hidden />
            )}
            {manager.uploading ? m.photo_uploading() : m.photo_add()}
          </Button>
          {manager.error && (
            <p role="alert" className="text-xs text-red-700 dark:text-red-400">
              {manager.error}
            </p>
          )}
        </div>
      )}

      {data.photos.length === 0 ? (
        <EmptyNote>{m.photos_empty()}</EmptyNote>
      ) : (
        <ul className="grid grid-cols-3 gap-2">
          {data.photos.map((photo) => {
            const isAvatar = photo.id === avatarPhotoId;
            const label = isAvatar ? m.face_title() : m.photo_set_avatar();
            return (
              <li
                key={photo.id}
                className="group relative overflow-hidden rounded-[--radius-button] bg-paper"
              >
                <img
                  src={photo.thumbUrl}
                  alt={photo.caption ?? ''}
                  loading="lazy"
                  className="aspect-square size-full object-cover"
                />
                {isAvatar && (
                  <span className="absolute left-1 top-1 rounded-full bg-surface/90 px-1.5 py-0.5 text-[0.625rem] text-ink">
                    {m.photo_is_avatar()}
                  </span>
                )}
                {canEdit && (
                  <button
                    type="button"
                    title={label}
                    aria-label={label}
                    onClick={() =>
                      manager.adjust({
                        photoId: photo.id,
                        url: photo.url,
                        face: isAvatar ? (data.avatar?.face ?? null) : null,
                      })
                    }
                    className="absolute inset-x-0 bottom-0 flex min-h-9 items-center justify-center gap-1 bg-surface/90 text-xs text-ink opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Star className="size-3.5" aria-hidden />
                    {label}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
