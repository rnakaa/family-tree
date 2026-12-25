import { Outlet } from '@tanstack/react-router';
import { PlazaProvider } from '@/components/plaza/PlazaProvider';
import { useUpdateHold } from '@/lib/app-update';

/**
 * ひろば・アバター作り・部屋の共通の枠。接続はここで1本だけ持つ。
 * 招待・プレゼント・実績の知らせは、どの画面にも出る係（NoticeProvider、#31）が出す。
 */
export function PlazaLayout() {
  // 歩いているときや対局の途中で、新しい版への読み込み直しをしない。
  useUpdateHold();
  return (
    <PlazaProvider>
      <Outlet />
    </PlazaProvider>
  );
}
