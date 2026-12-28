import type {
  AchievementBadge,
  AchievementTier,
  AvatarConfig,
  EconomyConfig,
  FlowerId,
  FortuneResult,
  GardenBed,
  GardenView,
  GiftDrop,
  ItemKind,
  ItemRarity,
  Notice,
  PlazaDecor,
  Season,
  Stem,
  TournamentInput,
  TournamentView,
  VersusRecord,
  WorldEffect,
} from '@family-tree/plaza';
import type {
  Answer,
  AuditEntry,
  CreatePersonInput,
  CreateSelfInput,
  Question,
  SearchResult,
  SessionUser,
  TreePayload,
  UpdateMeInput,
  UpdatePersonInput,
} from '@family-tree/shared';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { returnTarget } from './side';

const base = '/api/v1';

/** ログイン前でも開けるページ。ここでは追い出さない。 */
const openPaths = ['/login', '/invite/', '/join', '/reset-password'];
let redirecting = false;

/**
 * セッションが切れたら（90日経過やサーバーの入れ替え）ログイン画面へ戻す。
 * 放っておくと、画面は残ったまま操作だけが静かに失敗して分かりにくい。
 */
function handleSignedOut(): void {
  if (typeof window === 'undefined' || redirecting) return;
  const path = window.location.pathname;
  if (openPaths.some((open) => path.startsWith(open))) return;
  redirecting = true;
  const to = returnTarget(path + window.location.search);
  window.location.assign(to ? `/login?to=${encodeURIComponent(to)}` : '/login');
}

/** 合言葉での登録を受け付けているか（合言葉そのものは返らない）。 */
export interface JoinPassphraseStatus {
  active: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      credentials: 'include',
      ...init,
      headers: {
        // 画面で選んだ言語をそのまま伝える。アカウントに保存した言語より優先される
        // ので、ログイン前に切り替えた言語でも質問やメールの文面がそろう。
        'x-locale': getLocale(),
        ...(init.body && typeof init.body === 'string'
          ? { 'content-type': 'application/json' }
          : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, 'offline', m.error_offline());
  }
  if (response.status === 204 || response.status === 304) return undefined as T;
  const text = await response.text();
  const body = text ? (JSON.parse(text) as unknown) : undefined;
  if (!response.ok) {
    if (response.status === 401) handleSignedOut();
    const error = (
      body as {
        error?: { code: string; message: string; issues?: { path: string; message: string }[] };
      }
    )?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'error',
      error?.message ?? m.error_generic(),
      error?.issues,
    );
  }
  return body as T;
}

const json = (value: unknown) => JSON.stringify(value);

/** 花壇（#45）の道。date は開発用（その日の庭を見る）。 */
const gardenPath = (path: string, date?: string) =>
  `/plaza/garden/${path}${date ? `?date=${encodeURIComponent(date)}` : ''}`;

export interface PersonDetail {
  person: Record<string, unknown> & {
    id: string;
    version: number;
    familyName: string | null;
    givenName: string | null;
    familyKana: string | null;
    givenKana: string | null;
    familyRomaji: string | null;
    givenRomaji: string | null;
    calledBy: string | null;
    posthumousName: string | null;
    nameVariants: { script: string; family?: string; given?: string }[];
    formerFamilyNames: string[];
    aliases: string[];
    gender: string | null;
    birthDate: { year: number; month?: number; day?: number; qualifier: string } | null;
    deathDate: { year: number; month?: number; day?: number; qualifier: string } | null;
    isLiving: boolean;
    birthTime: string | null;
    birthOrder: number | null;
    birthPlaceId: string | null;
    deathPlaceId: string | null;
    bloodType: string | null;
    heightCm: number | null;
    handedness: string | null;
    note: string | null;
    hobbies: string[];
    skills: string[];
    languages: string[];
    dialect: string | null;
  };
  contacts: { id: string; kind: string; value: string; label: string | null; visibility: string }[];
  facts: {
    id: string;
    kind: string;
    title: string;
    detail: string | null;
    fromDate: { year: number; month?: number; day?: number; qualifier: string } | null;
    toDate: { year: number; month?: number; day?: number; qualifier: string } | null;
    placeId: string | null;
  }[];
  burial: {
    templeName: string | null;
    section: string | null;
    directions: string | null;
    placeId: string | null;
  } | null;
  places: {
    id: string;
    name: string;
    address: string | null;
    lat: number | null;
    lng: number | null;
  }[];
  photos: {
    id: string;
    url: string;
    thumbUrl: string;
    caption: string | null;
    takenYear: number | null;
    blurhash: string | null;
  }[];
  /** 代表写真。顔の位置で丸く切り出した版も来る。 */
  avatar: {
    photoId: string;
    url: string;
    roundUrl: string;
    face: { x: number; y: number; size: number } | null;
  } | null;
  parents: { unionId: string; personId: string; relation: string }[];
  spouses: {
    unionId: string;
    personId: string | null;
    type: string;
    endReason: string | null;
    startDate: { year: number; month?: number; day?: number; qualifier: string } | null;
    endDate: { year: number; month?: number; day?: number; qualifier: string } | null;
    version: number;
  }[];
  children: { unionId: string; personId: string; relation: string; position: number }[];
  answerCount: number;
}

export interface QuestionCard {
  question: {
    id: string;
    category: string;
    text: string;
    answerType: string;
    choices: string[];
  } | null;
  subject: { personId: string; display: string; isLiving: boolean } | null;
  answeredCount?: number;
  requested?: boolean;
}

export interface AnswerWithQuestion extends Answer {
  question: { text: string; category: string } | null;
  photos: { id: string; url: string; thumbUrl: string; blurhash: string | null }[];
}

/** 受け付ける画像の種類。HEICはiPhoneの既定なので入れておく。 */
const acceptedImageTypes = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/heic',
] as const;

export const maxPhotoBytes = 25 * 1024 * 1024;

export class PhotoError extends Error {
  constructor(readonly reason: 'too-large' | 'bad-type' | 'failed') {
    super(reason);
    this.name = 'PhotoError';
  }
}

/**
 * 写真を1枚上げる。
 * 署名付きURLをもらってそこへ直接送り、終わったことをAPIに伝える（要件 10章）。
 */
export async function uploadPhoto(file: File, personId?: string): Promise<{ photoId: string }> {
  if (file.size > maxPhotoBytes) throw new PhotoError('too-large');
  const contentType = (acceptedImageTypes as readonly string[]).includes(file.type)
    ? file.type
    : null;
  if (!contentType) throw new PhotoError('bad-type');

  const slot = await api.uploadUrl({
    contentType: contentType as (typeof acceptedImageTypes)[number],
    contentLength: file.size,
    personId,
  });

  const response = await fetch(slot.uploadUrl, {
    method: 'PUT',
    body: file,
    headers: slot.headers,
    // 手元ではAPIが直接受け取るので、Cookieを付ける必要がある。
    credentials: slot.uploadUrl.startsWith('/') ? 'include' : 'omit',
  }).catch(() => null);
  if (!response?.ok) throw new PhotoError('failed');

  await api.completePhoto(slot.photoId, { personId });
  return { photoId: slot.photoId };
}

export type TimelineKind =
  | 'birth'
  | 'death'
  | 'marriage'
  | 'separation'
  | 'education'
  | 'occupation'
  | 'residence'
  | 'certification'
  | 'other';

/** 案内ツアーの進み具合（rnakaa/family-tree#18）。 */
export interface TourProgress {
  version: number;
  step: string | null;
  completedAt: string | null;
  dismissedAt: string | null;
}

export interface TimelineEvent {
  id: string;
  kind: TimelineKind;
  date: { year: number; month?: number; day?: number; qualifier: string; calendar: string };
  sort: number;
  personIds: string[];
  title?: string | null;
  placeName?: string | null;
  reason?: string | null;
}

/** 地図に出すのは出身地と墓地だけ。 */
export type MarkerKind = 'birth' | 'grave';

export interface MappedPlace {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  markers: {
    kind: MarkerKind;
    personIds: string[];
    detail?: string | null;
  }[];
}

export interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  role: 'owner' | 'admin' | 'editor' | 'viewer';
  personId: string | null;
  locale: string;
  createdAt: string;
  disabledAt: string | null;
}

type DateInput = {
  year: number;
  month?: number;
  day?: number;
  qualifier: string;
  calendar?: string;
} | null;

export const api = {
  me: () => request<SessionUser>('/me'),
  onboarding: () => request<{ tours: Record<string, TourProgress> }>('/me/onboarding'),
  updateOnboarding: (
    tourId: string,
    input: {
      version: number;
      step?: string | null;
      status: 'active' | 'completed' | 'dismissed' | 'reset';
    },
  ) =>
    request<TourProgress & { tourId: string }>(`/me/onboarding/${tourId}`, {
      method: 'PUT',
      body: json(input),
    }),
  updateMe: (input: UpdateMeInput) =>
    request<SessionUser>('/me', { method: 'PATCH', body: json(input) }),
  /** 家系図の中の自分を選ぶ・外す・足す。 */
  takenPersons: () => request<{ personIds: string[] }>('/me/person/taken'),
  chooseSelf: (personId: string) =>
    request<SessionUser>('/me/person', { method: 'PUT', body: json({ personId }) }),
  clearSelf: () => request<SessionUser>('/me/person', { method: 'DELETE' }),
  createSelf: (input: CreateSelfInput) =>
    request<SessionUser>('/me/person', { method: 'POST', body: json(input) }),
  sessions: () =>
    request<
      {
        id: string;
        createdAt: string;
        updatedAt: string;
        expiresAt: string;
        ipAddress: string | null;
        userAgent: string | null;
        current: boolean;
      }[]
    >('/me/sessions'),
  revokeSession: (id: string) => request<{ ok: true }>(`/me/sessions/${id}`, { method: 'DELETE' }),

  tree: () => request<TreePayload>('/tree'),
  person: (id: string) => request<PersonDetail>(`/persons/${id}`),
  createPerson: (input: CreatePersonInput) =>
    request<{ id: string }>('/persons', { method: 'POST', body: json(input) }),
  updatePerson: (id: string, input: UpdatePersonInput) =>
    request<{ id: string; version: number }>(`/persons/${id}`, {
      method: 'PATCH',
      body: json(input),
    }),
  deletePerson: (id: string) => request<{ ok: true }>(`/persons/${id}`, { method: 'DELETE' }),
  /** 消した人の一覧（新しい順）。元に戻すときに選ぶ。 */
  deletedPersons: () =>
    request<{ id: string; display: string; birthYear: number | null; deletedAt: string }[]>(
      '/persons/deleted',
    ),
  restorePerson: (id: string) =>
    request<{ ok: true }>(`/persons/${id}/restore`, { method: 'POST' }),

  // 関係（夫婦・親子）
  linkRelation: (
    personId: string,
    anchor:
      | { kind: 'parent' | 'sibling'; personId: string; relation?: string }
      | { kind: 'child'; personId: string; relation?: string; unionId?: string | null }
      | { kind: 'spouse'; personId: string; unionType?: string; unionId?: string },
  ) =>
    request<{ ok: true; auditIds: string[] }>(`/persons/${personId}/relations`, {
      method: 'POST',
      body: json(anchor),
    }),
  /** 子を、別の夫婦（か1人の親）の子にする。`from` の組からは離れる。 */
  setParents: (
    childId: string,
    input: {
      from: string | null;
      to: { unionId: string; version: number } | { parents: string[] };
    },
  ) =>
    request<{ ok: true; unionId: string; auditIds: string[] }>(`/persons/${childId}/parents`, {
      method: 'POST',
      body: json(input),
    }),
  updateUnion: (
    id: string,
    input: {
      version: number;
      type?: string;
      startDate?: DateInput;
      endDate?: DateInput;
      endReason?: string | null;
    },
  ) =>
    request<{ id: string; version: number; auditIds: string[] }>(`/unions/${id}`, {
      method: 'PATCH',
      body: json(input),
    }),
  deleteUnion: (id: string) =>
    request<{ ok: true; auditId: string }>(`/unions/${id}`, { method: 'DELETE' }),
  updateChildRelation: (unionId: string, childId: string, relation: string) =>
    request<{ ok: true; auditIds: string[] }>(`/unions/${unionId}/children/${childId}`, {
      method: 'PATCH',
      body: json({ relation }),
    }),
  removeChild: (unionId: string, childId: string) =>
    request<{ ok: true; auditId: string }>(`/unions/${unionId}/children/${childId}`, {
      method: 'DELETE',
    }),
  reorderChildren: (unionId: string, childIds: string[]) =>
    request<{ ok: true }>(`/unions/${unionId}/children`, {
      method: 'PATCH',
      body: json({ childIds }),
    }),

  search: (q: string) => request<SearchResult[]>(`/search?q=${encodeURIComponent(q)}`),
  kinship: (to: string) =>
    request<{ kinship: { label: string; up: number; down: number; inLaw: boolean } | null }>(
      `/kinship?to=${encodeURIComponent(to)}`,
    ),

  todaysQuestion: (skip = false) =>
    request<QuestionCard>(`/questions/today${skip ? '?skip=true' : ''}`),
  questions: () => request<Question[]>('/questions'),
  answers: (personId: string) => request<AnswerWithQuestion[]>(`/persons/${personId}/answers`),
  createAnswer: (
    personId: string,
    input: { questionId?: string | null; body: string; photoIds?: string[] },
  ) => request<Answer>(`/persons/${personId}/answers`, { method: 'POST', body: json(input) }),

  settings: () =>
    request<{
      familyName: string;
      accentColor: string;
      rootPersonId: string | null;
      lastBackupAt: string | null;
    } | null>('/settings'),
  updateSettings: (input: {
    familyName?: string;
    accentColor?: string;
    rootPersonId?: string | null;
  }) => request<unknown>('/settings', { method: 'PATCH', body: json(input) }),

  createInvitation: (input: {
    role: string;
    email?: string;
    personId?: string;
    locale?: string;
    sendEmail: boolean;
  }) =>
    request<{ url: string; expiresAt: string }>('/invitations', {
      method: 'POST',
      body: json(input),
    }),
  lookupInvitation: (token: string) =>
    request<{
      email: string | null;
      role: string;
      personId: string | null;
      locale: string;
      familyName: string;
      expiresAt: string;
    }>(`/invitations/lookup?token=${encodeURIComponent(token)}`),
  acceptInvitation: (input: { token: string; email: string; password: string; name: string }) =>
    request<{ ok: true }>('/invitations/accept', { method: 'POST', body: json(input) }),

  checkJoin: (passphrase: string) =>
    request<{ ok: true }>('/join/check', { method: 'POST', body: json({ passphrase }) }),
  join: (input: { passphrase: string; name: string; email: string; password: string }) =>
    request<{ ok: true }>('/join', { method: 'POST', body: json(input) }),
  joinPassphrase: () => request<JoinPassphraseStatus>('/admin/join-passphrase'),
  setJoinPassphrase: (passphrase: string) =>
    request<JoinPassphraseStatus>('/admin/join-passphrase', {
      method: 'PUT',
      body: json({ passphrase }),
    }),
  stopJoinPassphrase: () =>
    request<JoinPassphraseStatus>('/admin/join-passphrase', { method: 'DELETE' }),

  passwordCheck: (password: string) =>
    request<{ breached: boolean; checked: boolean }>('/auth-help/password-check', {
      method: 'POST',
      body: json({ password }),
    }),
  redeemResetCode: (email: string, code: string) =>
    request<{ ok: boolean; token?: string }>('/auth-help/redeem-code', {
      method: 'POST',
      body: json({ email, code }),
    }),

  setAvatar: (
    personId: string,
    input: { photoId: string; face: { x: number; y: number; size: number } | null },
  ) => request<{ ok: true }>(`/persons/${personId}/avatar`, { method: 'PUT', body: json(input) }),

  uploadUrl: (input: { contentType: string; contentLength: number; personId?: string }) =>
    request<{ photoId: string; uploadUrl: string; headers: Record<string, string> }>(
      '/photos/upload-url',
      {
        method: 'POST',
        body: json(input),
      },
    ),
  updatePhoto: (id: string, input: { caption?: string | null; takenYear?: number | null }) =>
    request<{ id: string }>(`/photos/${id}`, { method: 'PATCH', body: json(input) }),
  removePersonPhoto: (personId: string, photoId: string) =>
    request<{ ok: true }>(`/persons/${personId}/photos/${photoId}`, { method: 'DELETE' }),
  completePhoto: (
    photoId: string,
    input: { personId?: string; caption?: string; setAsAvatar?: boolean },
  ) => request<{ ok: true }>(`/photos/${photoId}/complete`, { method: 'POST', body: json(input) }),

  exportGedcomUrl: (privatizeLiving: boolean) =>
    `${base}/export/gedcom?privatizeLiving=${privatizeLiving}`,
  // 経歴（学歴・職歴・住まい・資格・できごと）
  createFact: (personId: string, input: Record<string, unknown>) =>
    request<{ id: string }>(`/persons/${personId}/facts`, { method: 'POST', body: json(input) }),
  updateFact: (id: string, input: Record<string, unknown>) =>
    request<{ id: string }>(`/facts/${id}`, { method: 'PATCH', body: json(input) }),
  deleteFact: (id: string) => request<{ ok: true }>(`/facts/${id}`, { method: 'DELETE' }),

  // 連絡先・SNS
  createContact: (personId: string, input: Record<string, unknown>) =>
    request<{ id: string }>(`/persons/${personId}/contacts`, { method: 'POST', body: json(input) }),
  updateContact: (id: string, input: Record<string, unknown>) =>
    request<{ id: string }>(`/contacts/${id}`, { method: 'PATCH', body: json(input) }),
  deleteContact: (id: string) => request<{ ok: true }>(`/contacts/${id}`, { method: 'DELETE' }),

  // 墓所
  saveBurial: (personId: string, input: Record<string, unknown>) =>
    request<{ id: string }>(`/persons/${personId}/burial`, { method: 'PUT', body: json(input) }),

  // 場所
  places: (q: string) =>
    request<
      { id: string; name: string; address: string | null; lat: number | null; lng: number | null }[]
    >(`/places?q=${encodeURIComponent(q)}`),
  createPlace: (input: {
    name: string;
    /** 言語ごとの名前（地名の検索で分かったもの）。ほかの言語の画面で使う。 */
    names?: Partial<Record<'ja' | 'en' | 'ru', string>>;
    address?: string | null;
    lat?: number | null;
    lng?: number | null;
  }) => request<{ id: string; name: string }>('/places', { method: 'POST', body: json(input) }),
  geocode: (q: string) =>
    request<{
      enabled: boolean;
      results: {
        name: string;
        names?: Partial<Record<'ja' | 'en' | 'ru', string>>;
        address: string;
        lat: number;
        lng: number;
      }[];
    }>(`/places/search?q=${encodeURIComponent(q)}`),

  // 質問と回答
  allQuestions: () => request<Question[]>('/questions'),
  updateAnswer: (id: string, input: { body: string }) =>
    request<Answer>(`/answers/${id}`, { method: 'PATCH', body: json(input) }),
  deleteAnswer: (id: string) => request<{ ok: true }>(`/answers/${id}`, { method: 'DELETE' }),

  timeline: () =>
    request<{ events: TimelineEvent[]; range: { from: number | null; to: number | null } }>(
      '/timeline',
    ),
  placeMap: () => request<{ places: MappedPlace[] }>('/places/map'),

  audit: (entityType: string, entityId: string) =>
    request<AuditEntry[]>(
      `/audit?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}&limit=50`,
    ),
  revertAudit: (id: string) => request<{ ok: true }>(`/audit/${id}/revert`, { method: 'POST' }),
  /** 今した操作を取り消す。その操作が残した履歴を、まとめて1回で戻す。 */
  undoEdit: (ids: string[]) =>
    request<{ ok: true }>('/audit/revert', { method: 'POST', body: json({ ids }) }),

  users: () => request<AdminUser[]>('/admin/users'),
  updateUser: (
    id: string,
    input: { role?: AdminUser['role']; personId?: string | null; disabled?: boolean },
  ) => request<{ ok: true }>(`/admin/users/${id}`, { method: 'PATCH', body: json(input) }),
  resetLink: (id: string) =>
    request<{ url: string; expiresInMinutes: number }>(`/admin/users/${id}/reset-link`, {
      method: 'POST',
    }),
  /** ひろばの経済の様子といまの設定（オーナー・管理者、#30）。 */
  plazaEconomyReport: () => request<EconomyOverview>('/admin/plaza/economy'),
  /** 報酬・1日の上限・値段の倍率を変える（オーナー、#30）。 */
  savePlazaConfig: (config: EconomyConfig) =>
    request<{ config: EconomyConfig }>('/admin/plaza/config', {
      method: 'PUT',
      body: json(config),
    }),
  /** 1人のコインを足す・引く（オーナー）。 */
  adjustCoins: (userId: string, input: { delta: number; note: string }) =>
    request<{ balance: number; delta: number }>(`/admin/users/${userId}/coins`, {
      method: 'POST',
      body: json(input),
    }),
  /** 1人の品物を足す・引く（オーナー、#30）。 */
  adjustItems: (userId: string, input: { itemId: string; delta: number; note: string }) =>
    request<{ quantity: number }>(`/admin/users/${userId}/items`, {
      method: 'POST',
      body: json(input),
    }),

  status: () =>
    request<{
      lastBackupAt: string | null;
      lastBackupBytes: number | null;
      counts: Record<string, number>;
    }>('/admin/status'),

  plazaAvatar: () => request<{ avatar: AvatarConfig; saved: boolean }>('/plaza/avatar'),
  savePlazaAvatar: (avatar: AvatarConfig) =>
    request<{ avatar: AvatarConfig; saved: true }>('/plaza/avatar', {
      method: 'PUT',
      body: json(avatar),
    }),
  plazaWardrobe: () => request<PlazaWardrobe>('/plaza/wardrobe'),
  /** 広場の季節と誕生日の飾り。date は開発用の日付の切り替え（'YYYY-MM-DD' か 'YYYY-MM-DDTHH'）。 */
  plazaDecor: (date?: string) =>
    request<{ decor: PlazaDecor; now: string }>(
      date ? `/plaza/decor?date=${encodeURIComponent(date)}` : '/plaza/decor',
    ),
  giftRecipients: () =>
    request<{ people: { id: string; name: string }[] }>('/plaza/gift-recipients'),
  sendGift: (input: { to: string; item: string; message: string }) =>
    request<{ gift: GiftDrop }>('/plaza/gifts', { method: 'POST', body: json(input) }),
  openGift: (id: string) =>
    request<{ item: string }>(`/plaza/gifts/${id}/open`, { method: 'POST' }),
  /** お店の品を買って家族に贈る（#26）。date は開発用の日付の切り替え（本番では使われない）。 */
  buyGift: (
    input: {
      to: string;
      itemId: string;
      message?: string;
      wrap?: string | null;
      idempotencyKey: string;
    },
    date?: string,
  ) =>
    request<{ gift: GiftDrop; spent: number; duplicate: boolean }>(
      date ? `/plaza/gifts/buy?date=${encodeURIComponent(date)}` : '/plaza/gifts/buy',
      { method: 'POST', body: json(input) },
    ),
  plazaWallet: () => request<WalletSummary>('/plaza/wallet'),
  /** 持ち物（数・期限つき）と、身につけている物（#24）。 */
  plazaInventory: () =>
    request<{
      items: { itemId: string; quantity: number; expiresAt: string | null }[];
      loadout: Record<string, string>;
    }>('/plaza/inventory'),
  /** 持ち物の場所に品を置く（ペット、#44）。null で外す。 */
  setLoadout: (slot: string, itemId: string | null) =>
    request<{ loadout: Record<string, string> }>(`/plaza/loadout/${slot}`, {
      method: 'PUT',
      body: json({ itemId }),
    }),
  /** 受信箱（#31）：残しておく知らせの新しい順と、読んでいない数。 */
  plazaNotices: () => request<{ notices: Notice[]; unread: number }>('/plaza/notices'),
  /** 知らせを読んだことにする（#31）。 */
  readNotices: (input: { ids?: string[]; all?: boolean }) =>
    request<{ unread: number }>('/plaza/notices/read', { method: 'POST', body: json(input) }),
  /** いまの報酬・1日の上限・値段の倍率（値段の表示に使う、#30）。 */
  plazaEconomy: () => request<{ config: EconomyConfig }>('/plaza/economy'),
  /** ひろばの実績（#29）。 */
  plazaAchievements: () => request<AchievementStatus>('/plaza/achievements'),
  /** 持っているペットと名前、連れて歩いているペット（#44）。 */
  plazaPets: () =>
    request<{
      pets: { itemId: string; species: string; name: string | null }[];
      walking: string | null;
    }>('/plaza/pets'),
  /** ペットに名前を付ける（空なら消す、#44）。 */
  namePet: (itemId: string, name: string) =>
    request<{ itemId: string; name: string | null }>(`/plaza/pets/${itemId}/name`, {
      method: 'PUT',
      body: json({ name }),
    }),
  /** みんなの花壇（#45）。date は開発用の日付（本番では使われない）。 */
  plazaGarden: (date?: string) =>
    request<GardenView>(date ? `/plaza/garden?date=${encodeURIComponent(date)}` : '/plaza/garden'),
  /** 花壇に水をやる（1つの花壇に1日1回、#45）。 */
  waterBed: (personId: string, date?: string) =>
    request<{
      bed: GardenBed;
      bloomed: boolean;
      woke: boolean;
      reveal: { flower: FlowerId; variety: string; isNew: boolean } | null;
    }>(gardenPath(`${personId}/water`, date), { method: 'POST' }),
  /** 花壇に種をまく（植えかえも、#45）。hybrid なら、自分がかけ合わせた種。 */
  plantSeed: (personId: string, flower: string, hybrid: boolean, date?: string) =>
    request<{ bed: GardenBed }>(gardenPath(`${personId}/plant`, date), {
      method: 'POST',
      body: json({ flower, hybrid }),
    }),
  /** 咲いている花を摘んで、かごに入れる（#45）。 */
  cutBed: (personId: string, date?: string) =>
    request<{ bed: GardenBed; stem: Stem; count: number }>(gardenPath(`${personId}/cut`, date), {
      method: 'POST',
    }),
  /** 咲いている2つの花壇をかけ合わせて、種をもらう（#45）。 */
  crossBeds: (personId: string, withId: string, date?: string) =>
    request<{ flower: FlowerId }>(gardenPath(`${personId}/cross`, date), {
      method: 'POST',
      body: json({ with: withId }),
    }),
  /** 花束をつくって、その人の花壇に飾る（#45）。 */
  giveBouquet: (personId: string, input: { stems: Stem[]; message: string }, date?: string) =>
    request<{ bed: GardenBed }>(gardenPath(`${personId}/bouquet`, date), {
      method: 'POST',
      body: json(input),
    }),
  /** いま庭に来ている生き物に会う（#45）。 */
  meetVisitor: (id: string, date?: string) =>
    request<{ isNew: boolean }>(gardenPath(`visitors/${id}`, date), { method: 'POST' }),
  /** ディープライン（#61）の自分の設定（道具を全部持つか。デモ用）。 */
  deepLine: () => request<{ fullGear: boolean }>('/plaza/deep-line'),
  /** 今日のおみくじ（まだなら null）と、1回の値段（#43）。 */
  omikuji: () => request<{ today: FortuneResult | null; price: number }>('/plaza/omikuji'),
  /** 噴水にコインを投げる。今日の1回目なら、おみくじを引く（#43）。 */
  throwCoin: () =>
    request<{ fortune: FortuneResult; repeat: boolean; price: number; balance: number }>(
      '/plaza/omikuji',
      { method: 'POST' },
    ),
  /** 掲示板のトーナメント（#42）。 */
  tournaments: () => request<{ tournaments: TournamentView[] }>('/plaza/tournaments'),
  /** 「トーナメントをやろう」と貼り出す（#42）。 */
  createTournament: (input: TournamentInput) =>
    request<TournamentView>('/plaza/tournaments', { method: 'POST', body: json(input) }),
  /** 「参加したい」（票）。来られる日時の候補を選ぶ（#42）。 */
  joinTournament: (id: string, available: number[]) =>
    request<{ tournament: TournamentView; decided: boolean }>(`/plaza/tournaments/${id}/entry`, {
      method: 'POST',
      body: json({ available }),
    }),
  leaveTournament: (id: string) =>
    request<TournamentView>(`/plaza/tournaments/${id}/entry`, { method: 'DELETE' }),
  cancelTournament: (id: string) =>
    request<TournamentView>(`/plaza/tournaments/${id}/cancel`, { method: 'POST' }),
  /** 日時を変える（オーナー、#42）。 */
  rescheduleTournament: (id: string, startsAt: string) =>
    request<TournamentView>(`/plaza/tournaments/${id}`, {
      method: 'PATCH',
      body: json({ startsAt }),
    }),
  /** 自分とその人の、これまでの成績（#41）。 */
  versus: (userId: string) =>
    request<VersusRecord>(`/plaza/matches/versus/${encodeURIComponent(userId)}`),
  /** 名札の飾り（飾る実績3つまでと、称号）を変える（#29）。 */
  savePlazaProfile: (input: { badges: string[]; title: string | null }) =>
    request<PlazaProfile>('/plaza/profile', { method: 'PUT', body: json(input) }),
  /** ひろば全体の効き目：いまかかっているものと順番待ち（#28）。 */
  plazaEffects: (date?: string) =>
    request<{ active: WorldEffect | null; queue: WorldEffect[] }>(
      date ? `/plaza/effects?date=${encodeURIComponent(date)}` : '/plaza/effects',
    ),
  /** 特別な品を使う（景色・お天気は順番に、花火はその場で、#28）。 */
  applySpecial: (input: { itemId: string; variant?: string }, date?: string) =>
    request<{ kind: 'fireworks' } | { kind: 'effect'; effect: WorldEffect; queued: boolean }>(
      date ? `/plaza/effects?date=${encodeURIComponent(date)}` : '/plaza/effects',
      { method: 'POST', body: json(input) },
    ),
  /** オーナーが効き目を取り消す（#28）。 */
  cancelEffect: (id: string, date?: string) =>
    request<{ ok: true }>(
      date ? `/plaza/effects/${id}?date=${encodeURIComponent(date)}` : `/plaza/effects/${id}`,
      { method: 'DELETE' },
    ),
  /** お店の品ぞろえ。date は開発用の日付の切り替え（本番では使われない）。 */
  plazaStore: (date?: string) =>
    request<StoreListing>(date ? `/plaza/store?date=${encodeURIComponent(date)}` : '/plaza/store'),
  purchase: (input: { itemId: string; quantity?: number; idempotencyKey: string }, date?: string) =>
    request<PurchaseResult>(
      date ? `/plaza/store/purchase?date=${encodeURIComponent(date)}` : '/plaza/store/purchase',
      { method: 'POST', body: json(input) },
    ),
  /** 毎日のスタンプカード。date は開発用の日付の切り替え（本番では使われない）。 */
  plazaDaily: (date?: string) =>
    request<DailyStatus>(date ? `/plaza/daily?date=${encodeURIComponent(date)}` : '/plaza/daily'),
  claimDaily: (date?: string) =>
    request<DailyClaim>(
      date ? `/plaza/daily/claim?date=${encodeURIComponent(date)}` : '/plaza/daily/claim',
      { method: 'POST' },
    ),
  plazaWalletHistory: (cursor?: string) =>
    request<{ entries: CoinEntry[]; next: string | null }>(
      cursor
        ? `/plaza/wallet/history?cursor=${encodeURIComponent(cursor)}`
        : '/plaza/wallet/history',
    ),
};

/** コインの財布（rnakaa/family-tree#22）。 */
/** ひろばの経済の様子（#30）。 */
export interface EconomyReport {
  circulation: {
    total: number;
    wallets: number;
    median: number;
    top: { id: string; name: string; balance: number }[];
  };
  days: { day: string; in: Record<string, number>; out: Record<string, number> }[];
  rarity: { rarity: ItemRarity; items: number; owners: number }[];
  accounts: number;
  recent: {
    id: string;
    user: { id: string; name: string };
    delta: number;
    reason: string;
    ref: string | null;
    createdAt: string;
  }[];
}

export interface EconomyOverview {
  report: EconomyReport;
  config: EconomyConfig;
  defaults: EconomyConfig;
  limits: {
    reward: readonly [number, number];
    dailyGame: readonly [number, number];
    perDay: readonly [number, number];
    priceScale: readonly [number, number];
  };
}

/** ひろばの実績（#29）：数える物の値・とった段階・名札の飾り・家族の人数。 */
export interface AchievementStatus {
  everyone: number;
  stats: Record<string, number>;
  unlocked: { id: string; tier: AchievementTier; unlockedAt: string }[];
  profile: PlazaProfile;
}

export interface PlazaProfile {
  badges: AchievementBadge[];
  /** 称号（`実績のid:段階`）。 */
  title: string | null;
}

export interface WalletSummary {
  balance: number;
  /** 今日ゲームでもらった量と、1日の上限。 */
  today: { earned: number; cap: number };
  /** 次に1日の区切りが変わる時刻。 */
  resetAt: string;
}

/** お店に並ぶ品（rnakaa/family-tree#25）。 */
export interface StoreEntry {
  itemId: string;
  kind: ItemKind;
  price: number;
  owned: number;
  /** 期間限定なら、終わる時刻と、あと何回買えるか。 */
  limited: { endsAt: string; remaining: number | null } | null;
}

export interface StoreListing {
  day: string;
  items: StoreEntry[];
  picks: string[];
}

export interface PurchaseResult {
  itemId: string;
  quantity: number;
  spent: number;
  balance: number;
  duplicate: boolean;
}

/** 毎日のスタンプカード（rnakaa/family-tree#23）。 */
export interface DailyStatus {
  day: string;
  claimed: boolean;
  /** いまのカードのスタンプの数（今日のぶんを含む。7ならそろった）。 */
  stamps: number;
  /** スタンプ帳に入ったカードの数。 */
  cards: number;
  /** 続けて来た日数（見せるだけ）。 */
  streak: number;
  /** 今日のスタンプでもらえる（もらった）コイン。 */
  reward: number;
  /** 7つ目のスタンプのおまけ（オーナーが変えられる、#30）。 */
  bonus: number;
  season: Season;
}

export interface DailyClaim extends DailyStatus {
  delta: number;
  duplicate: boolean;
}

/** コインの記録の1行。 */
export interface CoinEntry {
  id: string;
  delta: number;
  reason: string;
  ref: string | null;
  balanceAfter: number;
  createdAt: string;
}

/** 持っている服と、今日のプレゼント（rnakaa/family-tree#8）。 */
export interface PlazaWardrobe {
  owned: string[];
  today: { sent: { to: { id: string; name: string }; itemId: string } | null; resetAt: string };
  inbox: GiftDrop[];
}
