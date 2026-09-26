import type { SceneryVariant, WeatherVariant, WorldEffect } from '@family-tree/plaza';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CloudSun, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

export const sceneryLabel: Record<SceneryVariant, () => string> = {
  yozakura: m.scenery_yozakura,
  'snow-country': m.scenery_snow_country,
  island: m.scenery_island,
  momiji: m.scenery_momiji,
  starry: m.scenery_starry,
  lantern: m.scenery_lantern,
};

export const weatherLabel: Record<WeatherVariant, () => string> = {
  rain: m.weather_rain,
  snow: m.weather_snow,
  rainbow: m.weather_rainbow,
};

/** 効き目の名前（「夜桜」「虹」など）。 */
export function effectName(effect: Pick<WorldEffect, 'kind' | 'variant'>): string {
  const label =
    effect.kind === 'scenery'
      ? sceneryLabel[effect.variant as SceneryVariant]
      : weatherLabel[effect.variant as WeatherVariant];
  return label ? label() : effect.variant;
}

/** 「7日」「1時間」「42分」のような長さ。数に合わせて言葉の形も変わる（ロシア語など）。 */
export function spanText(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const [value, unit] =
    minutes < 60
      ? [minutes, 'minute']
      : minutes < 24 * 60
        ? [Math.round(minutes / 60), 'hour']
        : [Math.round(minutes / (24 * 60)), 'day'];
  const locale = getLocale();
  const text = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: 'long',
  }).format(value);
  // 日本語は「7 日」と空くので、つめる。
  return locale === 'ja' ? text.replace(/\s+/g, '') : text;
}

/** 効き目を取り消したら、飾りと順番と持ち物を読み直す。 */
function useCancelEffect(id: string, dateOverride: string | undefined, onDone: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.cancelEffect(id, dateOverride),
    onSettled: () => {
      onDone();
      // 使った品は、使った人の持ち物に戻る。
      for (const key of ['plaza-decor', 'plaza-effects', 'plaza-inventory']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

/** オーナーの「取り消す」。押すと、確かめてから取り消す（使った品は、使った人に戻る）。 */
export function CancelEffect({ id, dateOverride }: { id: string; dateOverride?: string }) {
  const [confirming, setConfirming] = useState(false);
  const cancel = useCancelEffect(id, dateOverride, () => setConfirming(false));
  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        data-testid="effect-cancel"
        className="shrink-0 rounded-full px-1.5 text-xs text-muted underline-offset-2 hover:text-ink hover:underline"
      >
        {m.effect_cancel()}
      </button>
    );
  }
  return (
    <div className="mt-1 flex w-full flex-wrap items-center justify-end gap-1">
      <span className="mr-auto text-xs text-muted">{m.effect_cancel_confirm()}</span>
      <Button size="xs" variant="quiet" onClick={() => setConfirming(false)}>
        {m.effect_cancel_keep()}
      </Button>
      <Button
        size="xs"
        variant="danger"
        disabled={cancel.isPending}
        onClick={() => cancel.mutate()}
        data-testid="effect-cancel-confirm"
      >
        {m.effect_cancel()}
      </Button>
    </div>
  );
}

/**
 * いまひろば全体にかかっている効き目（#28）。
 * 「ゆいさんが景色を「夜桜」にしました（あと3日）」。オーナーは取り消せる。
 */
export function EffectBanner({
  effect,
  now,
  canCancel,
  dateOverride,
}: {
  effect: WorldEffect;
  /** サーバーの時計での、いまの時刻。 */
  now: number;
  canCancel: boolean;
  dateOverride?: string;
}) {
  const what = effectName(effect);
  const left = spanText(Date.parse(effect.endsAt) - now);
  const Icon = effect.kind === 'scenery' ? Ticket : CloudSun;
  const text = effect.by
    ? (effect.kind === 'scenery' ? m.effect_banner_scenery : m.effect_banner_weather)({
        name: effect.by.name,
        what,
        left,
      })
    : (effect.kind === 'scenery' ? m.effect_banner_scenery_anon : m.effect_banner_weather_anon)({
        what,
        left,
      });
  return (
    <div
      className="mt-3 flex flex-wrap items-start gap-1.5 rounded-[14px] bg-sunken/70 px-2.5 py-1.5 text-xs leading-snug text-ink"
      data-testid="plaza-effect"
      data-kind={effect.kind}
      data-variant={effect.variant}
    >
      <Icon className="mt-px size-3.5 shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1 break-keep [overflow-wrap:anywhere]">{text}</span>
      {canCancel && <CancelEffect key={effect.id} id={effect.id} dateOverride={dateOverride} />}
    </div>
  );
}
