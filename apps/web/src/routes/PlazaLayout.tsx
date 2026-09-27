import { Outlet } from '@tanstack/react-router';
import { PlazaProvider } from '@/components/plaza/PlazaProvider';

/**
 * ひろば・アバター作り・部屋の共通の枠。接続はここで1本だけ持つ。
 * 招待・プレゼント・実績の知らせは、どの画面にも出る係（NoticeProvider、#31）が出す。
 */
export function PlazaLayout() {
  return (
    <PlazaProvider>
      <Outlet />
    </PlazaProvider>
  );
}
