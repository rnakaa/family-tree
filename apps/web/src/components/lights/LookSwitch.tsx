import { SegmentedControl } from '@/components/ui/misc';
import { setLook, useLook } from '@/lib/look';
import * as m from '@/paraglide/messages.js';

/** 灯りの演出と、いままでの見た目を見比べるための切り替え（試作のあいだだけ置く）。 */
export function LookSwitch({ className }: { className?: string }) {
  const look = useLook();
  return (
    <SegmentedControl
      label={m.look_label()}
      value={look}
      onChange={setLook}
      size="sm"
      className={className}
      options={[
        { value: 'lights' as const, label: m.look_lights() },
        { value: 'classic' as const, label: m.look_classic() },
      ]}
    />
  );
}
