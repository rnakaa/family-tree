import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { api, PhotoError, uploadPhoto } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import type { Face } from './FacePositionDialog';

function errorMessage(cause: unknown): string {
  if (cause instanceof PhotoError) {
    if (cause.reason === 'too-large') return m.photo_too_large();
    if (cause.reason === 'bad-type') return m.photo_bad_type();
  }
  return m.photo_failed();
}

export interface Adjusting {
  photoId: string;
  url: string;
  face: Face | null;
}

/**
 * 写真の追加と、顔の位置あわせをまとめて扱う。
 * パネル上部の「写真を変える」と、写真タブの「写真を追加」が同じ流れを使う。
 */
export function usePhotoManager(personId: string) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<Adjusting | null>(null);

  const refresh = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['person', personId] }),
        queryClient.invalidateQueries({ queryKey: ['tree'] }),
      ]),
    [queryClient, personId],
  );

  const upload = useMutation({
    mutationFn: async (file: File) => (await uploadPhoto(file, personId)).photoId,
    onSuccess: async (photoId) => {
      setError(null);
      await refresh();
      // 上げたらそのまま顔の位置あわせへ。丸いアイコンに使われるため。
      const fresh = await api.person(personId).catch(() => null);
      const photo = fresh?.photos.find((candidate) => candidate.id === photoId);
      setAdjusting({ photoId, url: photo?.url ?? '', face: null });
    },
    onError: (cause) => setError(errorMessage(cause)),
  });

  const saveAvatar = useMutation({
    mutationFn: (input: { photoId: string; face: Face | null }) => api.setAvatar(personId, input),
    onSuccess: async () => {
      setAdjusting(null);
      await refresh();
    },
    onError: () => setError(m.photo_failed()),
  });

  const pick = useCallback(() => fileInput.current?.click(), []);

  const onFileChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) upload.mutate(file);
    },
    [upload],
  );

  return {
    fileInput,
    onFileChange,
    pick,
    uploading: upload.isPending,
    error,
    adjusting,
    adjust: setAdjusting,
    cancelAdjust: () => setAdjusting(null),
    saveFace: (face: Face) => adjusting && saveAvatar.mutate({ photoId: adjusting.photoId, face }),
  };
}
