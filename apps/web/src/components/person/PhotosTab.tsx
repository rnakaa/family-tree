import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ImagePlus, Star, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Field, Input } from '@/components/ui/field';
import { Badge, Spinner } from '@/components/ui/misc';
import { api, type PersonDetail } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import type { usePhotoManager } from './usePhotoManager';

type Photo = PersonDetail['photos'][number];

/**
 * 写真の一覧と追加（要件 6章「プロフィール写真のアップロードと丸型トリミング」、
 * 7章「写真（複数、撮影年・説明付き）」）。
 * 開くと大きく見られ、説明と撮影年をあとから書き足せる。
 */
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
  const [openIndex, setOpenIndex] = useState<number | null>(null);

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
            <p role="alert" className="text-xs text-danger">
              {manager.error}
            </p>
          )}
        </div>
      )}

      {data.photos.length === 0 ? (
        <EmptyState icon={<ImagePlus />} title={m.photos_empty()}>
          {m.photos_empty_lead()}
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-3 gap-1.5">
          {data.photos.map((photo, index) => {
            const isAvatar = photo.id === avatarPhotoId;
            return (
              <li key={photo.id} className="group relative">
                <button
                  type="button"
                  onClick={() => setOpenIndex(index)}
                  aria-label={photo.caption || m.photo_open()}
                  className="relative block aspect-square w-full overflow-hidden rounded-[12px] bg-sunken"
                >
                  <img
                    src={photo.thumbUrl}
                    alt={photo.caption ?? ''}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:scale-[1.04]"
                  />
                  {(photo.caption || photo.takenYear) && (
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-2 pb-1.5 pt-5 text-left text-[0.6875rem] leading-tight text-white">
                      {photo.takenYear && <span className="year mr-1">{photo.takenYear}</span>}
                      <span className="line-clamp-1">{photo.caption}</span>
                    </span>
                  )}
                </button>
                {isAvatar && (
                  <span className="pointer-events-none absolute left-1.5 top-1.5">
                    <Badge className="bg-surface/90 text-ink shadow-xs">
                      <Star className="size-3 fill-current" aria-hidden />
                      {m.photo_is_avatar()}
                    </Badge>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Lightbox
        data={data}
        index={openIndex}
        onIndexChange={setOpenIndex}
        canEdit={canEdit}
        onSetAvatar={(photo) => {
          setOpenIndex(null);
          manager.adjust({
            photoId: photo.id,
            url: photo.url,
            face: photo.id === avatarPhotoId ? (data.avatar?.face ?? null) : null,
          });
        }}
      />
    </div>
  );
}

function Lightbox({
  data,
  index,
  onIndexChange,
  canEdit,
  onSetAvatar,
}: {
  data: PersonDetail;
  index: number | null;
  onIndexChange: (index: number | null) => void;
  canEdit: boolean;
  onSetAvatar: (photo: Photo) => void;
}) {
  const queryClient = useQueryClient();
  const [confirm, confirmDialog] = useConfirm();
  const photo = index !== null ? data.photos[index] : undefined;
  const [caption, setCaption] = useState('');
  const [year, setYear] = useState('');
  const [saved, setSaved] = useState(false);
  const personId = data.person.id;

  useEffect(() => {
    setCaption(photo?.caption ?? '');
    setYear(photo?.takenYear ? String(photo.takenYear) : '');
    setSaved(false);
  }, [photo]);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['person', personId] }),
      queryClient.invalidateQueries({ queryKey: ['tree'] }),
    ]);

  const save = useMutation({
    mutationFn: () =>
      api.updatePhoto(photo!.id, {
        caption: caption.trim() || null,
        takenYear: year ? Number(year) : null,
      }),
    onSuccess: async () => {
      setSaved(true);
      await refresh();
    },
  });

  const remove = useMutation({
    mutationFn: () => api.removePersonPhoto(personId, photo!.id),
    onSuccess: async () => {
      onIndexChange(null);
      await refresh();
    },
  });

  const count = data.photos.length;
  const step = (delta: number) =>
    index !== null && count > 0 && onIndexChange((index + delta + count) % count);

  return (
    <Dialog.Root open={!!photo} onOpenChange={(open) => !open && onIndexChange(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/85 backdrop-blur-sm" />
        <Dialog.Content
          className="fixed inset-0 z-50 flex flex-col outline-none md:flex-row"
          onKeyDown={(event) => {
            if (event.target instanceof HTMLInputElement) return;
            if (event.key === 'ArrowRight') step(1);
            if (event.key === 'ArrowLeft') step(-1);
          }}
        >
          <Dialog.Title className="sr-only">{photo?.caption || m.profile_photos()}</Dialog.Title>
          <div className="relative flex min-h-0 flex-1 items-center justify-center p-4 md:p-10">
            {photo && (
              <img
                key={photo.id}
                src={photo.url}
                alt={photo.caption ?? ''}
                className="max-h-full max-w-full animate-pop-in rounded-[12px] object-contain shadow-panel"
              />
            )}
            {count > 1 && (
              <>
                <button
                  type="button"
                  aria-label={m.photo_prev()}
                  onClick={() => step(-1)}
                  className="absolute left-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20"
                >
                  <ChevronLeft className="size-5" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={m.photo_next()}
                  onClick={() => step(1)}
                  className="absolute right-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20 md:right-3"
                >
                  <ChevronRight className="size-5" aria-hidden />
                </button>
              </>
            )}
            <Dialog.Close
              aria-label={m.close()}
              className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20"
            >
              <X className="size-5" aria-hidden />
            </Dialog.Close>
            {count > 1 && index !== null && (
              <p className="year absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/40 px-3 py-1 text-xs text-white/80">
                {index + 1} / {count}
              </p>
            )}
          </div>

          <aside
            className={cn(
              'flex w-full shrink-0 flex-col gap-4 bg-surface p-5 md:w-80',
              !canEdit && !photo?.caption && !photo?.takenYear && 'hidden md:flex',
            )}
          >
            {canEdit ? (
              <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  save.mutate();
                }}
              >
                <Field label={m.photo_caption()}>
                  {(id) => (
                    <Input
                      id={id}
                      value={caption}
                      maxLength={400}
                      placeholder={m.photo_caption_placeholder()}
                      onChange={(event) => {
                        setCaption(event.target.value);
                        setSaved(false);
                      }}
                    />
                  )}
                </Field>
                <Field label={m.photo_taken_year()}>
                  {(id) => (
                    <Input
                      id={id}
                      type="number"
                      inputMode="numeric"
                      min={1800}
                      max={3000}
                      className="tabular w-32"
                      value={year}
                      onChange={(event) => {
                        setYear(event.target.value);
                        setSaved(false);
                      }}
                    />
                  )}
                </Field>
                <div className="flex items-center justify-end gap-3">
                  {saved && <span className="text-xs text-muted">{m.edit_saved_quietly()}</span>}
                  <Button type="submit" variant="primary" size="sm" disabled={save.isPending}>
                    {save.isPending ? <Spinner className="size-4" /> : m.save()}
                  </Button>
                </div>
              </form>
            ) : (
              <div>
                {photo?.takenYear && <p className="year text-sm text-muted">{photo.takenYear}</p>}
                {photo?.caption && <p className="serif mt-1 text-lg text-ink">{photo.caption}</p>}
              </div>
            )}

            {canEdit && photo && (
              <div className="mt-auto flex flex-col gap-2 border-t border-line pt-4">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onSetAvatar(photo)}
                >
                  <Star className="size-4" aria-hidden />
                  {photo.id === data.avatar?.photoId ? m.face_title() : m.photo_set_avatar()}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  disabled={remove.isPending}
                  onClick={async () => {
                    const ok = await confirm({
                      title: m.photo_remove_confirm(),
                      body: m.photo_remove_note(),
                      confirmLabel: m.photo_remove(),
                      danger: true,
                    });
                    if (ok) remove.mutate();
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                  {m.photo_remove()}
                </Button>
              </div>
            )}
          </aside>
          {confirmDialog}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
