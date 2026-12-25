import { ApiError } from '@/lib/api';
import * as m from '@/paraglide/messages.js';

/** 失敗の理由を、次に何をすればよいか分かる言葉にする。 */
export function errorMessage(cause: unknown): string {
  if (!(cause instanceof ApiError)) return m.error_generic();
  if (cause.code === 'version_conflict') return m.error_conflict();
  if (cause.status >= 500) return m.error_generic();
  return cause.message;
}

/** 保存や削除に失敗したときの知らせ。押したボタンのすぐそばに置く。 */
export function SaveError({ cause }: { cause: unknown }) {
  if (!cause) return null;
  return (
    <p role="alert" className="rounded-[12px] bg-danger/10 px-3 py-2 text-sm text-danger">
      {errorMessage(cause)}
    </p>
  );
}
