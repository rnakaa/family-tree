import {
  avatarColor,
  type BuildingId,
  catalogItem,
  type Emote,
  FIREWORKS_SET_MS,
  type FireworksOccasion,
  type FortuneResult,
  fireworksShow,
  type GameId,
  nearestSeat,
  newYearCountdown,
  PAT_REACH,
  type PlazaDecor,
  type PortalId,
  parseDecorDate,
  portals,
  resolvePosition,
  routeToBuilding,
  routeToFountain,
  routeToPortal,
  type Season,
  type SeatRef,
  type WeatherVariant,
  wearItem,
  weatherVariants,
} from '@family-tree/plaza';
import type { SessionUser } from '@family-tree/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Armchair,
  Backpack,
  Cake,
  ClipboardList,
  Coins,
  Fish,
  Flower2,
  Gamepad2,
  Gift,
  Hourglass,
  Leaf,
  PawPrint,
  PersonStanding,
  RefreshCw,
  Shirt,
  Snowflake,
  Sparkles,
  Store,
  Sun,
  Trophy,
  Users,
} from 'lucide-react';
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { NoticeBell } from '@/components/notices/NoticeBell';
import { createCameraView, useSkyGlance } from '@/components/plaza/controls/CameraRig';
import { Joystick } from '@/components/plaza/controls/Joystick';
import { LabelLayer, LabelRegistry } from '@/components/plaza/Labels';
import { usePlaza } from '@/components/plaza/PlazaProvider';
import { PlazaScene } from '@/components/plaza/PlazaScene';
import {
  eveningPalette,
  overcastPalette,
  plazaPalette,
  seasonalPalette,
} from '@/components/plaza/palette';
import { detectQuality } from '@/components/plaza/quality';
import { AquariumFishCard, AquariumSheet } from '@/components/plaza/ui/AquariumSheet';
import { BagPanel } from '@/components/plaza/ui/BagPanel';
import { BoardSheet } from '@/components/plaza/ui/BoardSheet';
import { BubbleEditor } from '@/components/plaza/ui/BubbleEditor';
import { CoinBadge } from '@/components/plaza/ui/CoinBadge';
import { CoinPanel } from '@/components/plaza/ui/CoinPanel';
import { EmoteBar } from '@/components/plaza/ui/EmoteBar';
import { FortuneCard } from '@/components/plaza/ui/FortuneCard';
import { GiftReveal } from '@/components/plaza/ui/GiftReveal';
import { GiftSheet } from '@/components/plaza/ui/GiftSheet';
import { catalogName } from '@/components/plaza/ui/ItemIcon';
import { PlayerCard } from '@/components/plaza/ui/PlayerCard';
import { PortalDialog } from '@/components/plaza/ui/PortalDialog';
import { StampCard } from '@/components/plaza/ui/StampCard';
import { AquariumDialog, BoardDialog, StoreDialog } from '@/components/plaza/ui/StoreDialog';
import { StoreSheet } from '@/components/plaza/ui/StoreSheet';
import { EffectBanner } from '@/components/plaza/ui/WorldEffect';
import { petSpots } from '@/components/plaza/world/Pet';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import {
  ApiError,
  type AquariumSection,
  api,
  type DailyClaim,
  type DailyStatus,
  type DisplayedFish,
} from '@/lib/api';
import { duelGameName, gameName as gameNameOf, portalName } from '@/lib/games';
import { useReducedMotion } from '@/lib/media';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** いまのテーマが暗いか（切り替えにもついていく）。 */
function useDarkTheme(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  useEffect(() => {
    const observer = new MutationObserver(() =>
      setDark(document.documentElement.dataset.theme === 'dark'),
    );
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);
  return dark;
}

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const PROMPT_KEY = 'family-tree.plaza-avatar-prompt';
/** お店に一度入ったか（入ったら、上のボタンからも開ける）。 */
const STORE_KEY = 'family-tree.plaza-store-visited';

function storeRemembered(): boolean {
  try {
    return localStorage.getItem(STORE_KEY) === '1';
  } catch {
    return false;
  }
}

function promptDismissed(): boolean {
  try {
    return localStorage.getItem(PROMPT_KEY) === 'later';
  } catch {
    return false;
  }
}

const seasonLabel: Record<Season, () => string> = {
  spring: m.plaza_season_spring,
  summer: m.plaza_season_summer,
  autumn: m.plaza_season_autumn,
  winter: m.plaza_season_winter,
};
const seasonIcon: Record<Season, typeof Sun> = {
  spring: Flower2,
  summer: Sun,
  autumn: Leaf,
  winter: Snowflake,
};

/** 開発用の日付の切り替え（それぞれの季節の、ある日）。 */
function trialDates(year: number): { label: () => string; date: string }[] {
  return [
    { label: m.plaza_season_spring, date: `${year}-04-06` },
    { label: m.plaza_season_summer, date: `${year}-08-10T19` },
    { label: m.plaza_season_autumn, date: `${year}-10-20` },
    { label: m.plaza_season_winter, date: `${year}-12-25` },
    // 大みそか：少し待つと、カウントダウンと0時の花火（#40）。
    { label: m.plaza_new_years_eve, date: `${year}-12-31T23:59:40` },
    { label: m.plaza_new_year, date: `${year + 1}-01-01` },
  ];
}

/** 誕生日の人の名前を「ゆいさん、けんさん」のようにつなぐ。 */
function birthdayNames(decor: PlazaDecor | null): string | null {
  if (!decor?.birthdays.length) return null;
  const names = decor.birthdays.map((person) => m.plaza_birthday_name({ name: person.name }));
  return new Intl.ListFormat(getLocale(), { type: 'conjunction' }).format(names);
}

/**
 * ひろば。ログインしている家族が、アバターで集まる3Dの広場（rnakaa/family-tree#1）。
 * 季節と誕生日で見た目が変わる（rnakaa/family-tree#10）。dateOverride は開発用の日付。
 */
export function PlazaPage({ me, dateOverride }: { me: SessionUser; dateOverride?: string }) {
  const {
    state,
    connection,
    status,
    setLocation,
    cover,
    reveal,
    enterRoom,
    online,
    fireworks,
    outgoingDuel,
    duelResult,
    challenge,
    cancelDuel,
  } = usePlaza();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isOwner = me.role === 'owner';
  const view = useRef(createCameraView()).current;
  const dark = useDarkTheme();
  // 今日の飾りはサーバーが日本時間で決める。日付が変わるのに合わせて、ときどき聞き直す。
  const decorQuery = useQuery({
    queryKey: ['plaza-decor', dateOverride ?? null],
    queryFn: () => api.plazaDecor(dateOverride),
    refetchInterval: dateOverride ? false : 15 * 60_000,
    retry: false,
  });
  const decor = decorQuery.data?.decor ?? null;
  const season = decor?.season ?? null;
  const evening = decor?.evening ?? false;
  // ひろば全体の効き目（#28）：景色はもう season と evening に入っている。お天気は、ここで降らせる。
  const effect = decor?.effect ?? null;
  const weather =
    effect?.kind === 'weather' && (weatherVariants as readonly string[]).includes(effect.variant)
      ? (effect.variant as WeatherVariant)
      : null;
  const overcast = weather === 'rain' || weather === 'snow';

  // 花火（#40）：ひろばの時計で、いつ上がるかを決める（開発用の日付なら、その日のその時刻から進む）。
  const clockBase = useMemo(() => {
    const at = dateOverride ? parseDecorDate(dateOverride) : null;
    return at ? { at: at.getTime(), since: Date.now() } : null;
  }, [dateOverride]);
  const clock = useCallback(
    () => (clockBase ? clockBase.at + (Date.now() - clockBase.since) : state.serverNow()),
    [clockBase, state],
  );
  const birthday = (decor?.birthdays.length ?? 0) > 0;
  const [show, setShow] = useState<{
    occasion: Exclude<FireworksOccasion, 'set'> | null;
    live: boolean;
    countdown: number | null;
  }>({ occasion: null, live: false, countdown: null });
  useEffect(() => {
    const update = () => {
      const now = clock();
      const next = { ...fireworksShow(now, birthday), countdown: newYearCountdown(now) };
      setShow((current) =>
        current.occasion === next.occasion &&
        current.live === next.live &&
        current.countdown === next.countdown
          ? current
          : next,
      );
    };
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [clock, birthday]);
  // 花火の夜は、街灯のともる夜の空にする（夕方の空では、花火が目立たないため）。
  const fireworksNight = show.occasion !== null;

  const palette = useMemo(() => {
    const base = plazaPalette(dark || fireworksNight);
    if (!season) return base;
    const seasonal = seasonalPalette(base, season);
    const lit = evening ? eveningPalette(seasonal) : seasonal;
    return overcast ? overcastPalette(lit) : lit;
  }, [dark, fireworksNight, season, evening, overcast]);
  const names = birthdayNames(decor);
  const crowned = useMemo(
    () => new Set(decor?.birthdays.flatMap((person) => (person.userId ? [person.userId] : []))),
    [decor],
  );
  const SeasonIcon = season ? seasonIcon[season] : null;

  // 残り時間は、サーバーの時計で数える（画面の時計のずれと、開発用の日付に左右されない）。
  const serverOffset = decorQuery.data
    ? Date.parse(decorQuery.data.now) - decorQuery.dataUpdatedAt
    : 0;
  const [, tick] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!effect) return;
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, [effect]);
  // 終わる時刻（次の効き目が始まる時刻）に、飾りを読み直す。
  useEffect(() => {
    if (!effect) return;
    const wait = Date.parse(effect.endsAt) - (Date.now() + serverOffset);
    const timer = setTimeout(
      () => void queryClient.invalidateQueries({ queryKey: ['plaza-decor'] }),
      Math.min(Math.max(wait, 0) + 1500, 2 ** 31 - 1),
    );
    return () => clearTimeout(timer);
  }, [effect, serverOffset, queryClient]);

  // 画面の下に、少しのあいだだけ出す知らせ（効き目を使った・花火が上がった）。
  const [notice, setNotice] = useState<{ text: string; at: number } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  // 花火（#28）：だれかが打ち上げたら、みんなの空に上がる。ひろばに来る前の花火は、知らせない。
  const seenFireworks = useRef(fireworks?.at ?? 0);
  useEffect(() => {
    if (!fireworks || fireworks.at <= seenFireworks.current) return;
    seenFireworks.current = fireworks.at;
    setNotice({
      text:
        fireworks.reason === 'tournament'
          ? m.fireworks_tournament({ name: fireworks.by })
          : m.fireworks_notice({ name: fireworks.by }),
      at: fireworks.at,
    });
  }, [fireworks]);
  // 花火と虹は空に出るので、そのあいだカメラが空を見上げる（虹は出たときに少しだけ）。
  useSkyGlance(view, fireworks ? fireworks.at + FIREWORKS_SET_MS : null);
  // 花火セットが上がっているあいだ（と、火の粉が消えるまで）だけ、花火を描く。
  const [setLive, setSetLive] = useState(false);
  useEffect(() => {
    if (!fireworks) return;
    const wait = fireworks.at + FIREWORKS_SET_MS + 6000 - Date.now();
    if (wait <= 0) return;
    setSetLive(true);
    const timer = setTimeout(() => setSetLive(false), wait);
    return () => clearTimeout(timer);
  }, [fireworks]);
  // 大みそかと誕生日の夜の花火（#40）。始まったら一度だけ知らせる。
  const announced = useRef<string | null>(null);
  useEffect(() => {
    if (!show.live || !show.occasion || announced.current === show.occasion) return;
    announced.current = show.occasion;
    // 0時は「あけましておめでとう」が出るので、知らせは重ねない。
    if (show.countdown !== null) return;
    setNotice({
      text:
        show.occasion === 'new-year'
          ? m.fireworks_new_year_eve()
          : m.fireworks_birthday({ names: birthdayNames(decor) ?? '' }),
      at: Date.now(),
    });
  }, [show.live, show.occasion, show.countdown, decor]);
  // 「花火を見上げる」：いつものカメラは地面を見下ろしていて、空が映らないため。
  const [lookUp, setLookUp] = useState(false);
  useEffect(() => {
    if (!show.occasion) setLookUp(false);
  }, [show.occasion]);
  useSkyGlance(view, lookUp ? Number.POSITIVE_INFINITY : null);
  // カウントダウンが始まったら、0時の1分あとまで空を見上げる。
  const [countdownGlance, setCountdownGlance] = useState<number | null>(null);
  useEffect(() => {
    if (show.countdown === null || countdownGlance !== null) return;
    setCountdownGlance(Date.now() + show.countdown * 1000 + 60_000);
  }, [show.countdown, countdownGlance]);
  useSkyGlance(view, countdownGlance);
  const calm = useReducedMotion();
  const pageRef = useRef<HTMLDivElement>(null);
  const bursts = useRef(0);
  const countBurst = useCallback(() => {
    bursts.current++;
    pageRef.current?.setAttribute('data-fireworks-bursts', String(bursts.current));
  }, []);
  const [rainbowGlance, setRainbowGlance] = useState<number | null>(null);
  const glancedRainbow = useRef<string | null>(null);
  useEffect(() => {
    if (weather !== 'rainbow' || !effect || glancedRainbow.current === effect.id) return;
    glancedRainbow.current = effect.id;
    setRainbowGlance(Date.now() + 8000);
  }, [weather, effect]);
  useSkyGlance(view, rainbowGlance);

  // 左上の札の下端。スマホでは、案内をその下に出す（誕生日などで札の高さが変わる）。
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelBottom, setPanelBottom] = useState(136);
  useEffect(() => {
    const element = panelRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      setPanelBottom(Math.round(element.getBoundingClientRect().bottom)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const [webgl] = useState(supportsWebGL);
  const [hintVisible, setHintVisible] = useState(true);
  const [panel, setPanel] = useState<'people' | 'places' | 'coins' | 'bag' | null>(null);
  const [quality] = useState(detectQuality);
  const [labels] = useState(() => new LabelRegistry());

  useSyncExternalStore(state.subscribe, state.getVersion);
  const players = state.list();
  const avatar = useQuery({ queryKey: ['plaza-avatar'], queryFn: api.plazaAvatar });

  // プレゼント：贈る画面と、自分あての箱を開ける。
  const [giftOpen, setGiftOpen] = useState(false);
  const [revealed, setRevealed] = useState<{ item: string; from: string; message: string } | null>(
    null,
  );
  const myGifts = [...state.gifts.values()].filter(
    (box) => box.gift.to === state.selfId && !box.opened,
  );
  const openGift = useMutation({
    mutationFn: (box: (typeof myGifts)[number]) =>
      api.openGift(box.gift.id).then(({ item }) => ({
        item,
        from: box.gift.from.name,
        message: box.gift.message,
      })),
    onSuccess: (result) => {
      setRevealed(result);
      void queryClient.invalidateQueries({ queryKey: ['plaza-wardrobe'] });
    },
  });
  // もらった服を、その場で着る（みんなの画面の自分も着替える）。
  const wear = useMutation({
    mutationFn: async (itemId: string) => {
      const current = avatar.data?.avatar ?? (await api.plazaAvatar()).avatar;
      const item = wearItem(itemId)!;
      return api.savePlazaAvatar({
        ...current,
        outfit: { ...current.outfit, [item.slot]: itemId },
      });
    },
    onSuccess: (result) => {
      queryClient.setQueryData(['plaza-avatar'], result);
      connection.send({ t: 'avatar' });
      if (state.selfId) state.playEmote(state.selfId, 'spin');
    },
  });
  // 毎日のスタンプカード（#23）：その日に初めてひろばに入ったときだけ出して、すぐ押す。
  const daily = useQuery({
    queryKey: ['plaza-daily', dateOverride ?? null],
    queryFn: () => api.plazaDaily(dateOverride),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const [stamp, setStamp] = useState<{ status: DailyStatus; claimed: DailyClaim | null } | null>(
    null,
  );
  const stampShownFor = useRef<string | null>(null);
  const claimStamp = useMutation({
    mutationFn: () => api.claimDaily(dateOverride),
    onSuccess: (result) => {
      setStamp((current) => (current ? { ...current, claimed: result } : current));
      queryClient.setQueryData(['plaza-daily', dateOverride ?? null], result);
      void queryClient.invalidateQueries({ queryKey: ['plaza-wallet'] });
    },
    onError: () => setStamp(null),
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: その日のカードを、一度だけ出す
  useEffect(() => {
    const status = daily.data;
    if (!status || status.claimed || stampShownFor.current === status.day) return;
    stampShownFor.current = status.day;
    setStamp({ status, claimed: null });
    claimStamp.mutate();
  }, [daily.data]);
  const dailyState = !daily.data ? 'loading' : stamp ? 'shown' : 'done';

  const [promptHidden, setPromptHidden] = useState(promptDismissed);
  // 一覧を開いているあいだは、はじめての案内を引っ込める（スマホでは重なるため）。
  const showPrompt =
    avatar.data?.saved === false && !promptHidden && panel === null && stamp === null;

  const emote = useCallback(
    (e: Emote) => {
      if (!state.selfId) return;
      state.playEmote(state.selfId, e);
      connection.send({ t: 'emote', e });
      setHintVisible(false);
    },
    [state, connection],
  );

  // ひろばに立つ。離れるときは、残った人たちの姿を片付ける（戻ったら新しく受け取る）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いたときに一度だけ
  useEffect(() => {
    setLocation({ kind: 'plaza' });
    return () => state.resetPlaza();
  }, []);

  // 自分の姿が届いたら、暗転から明ける。
  const standing = !!state.selfId && state.poses.has(state.selfId);
  useEffect(() => {
    if (standing) reveal();
  }, [standing, reveal]);
  useEffect(() => {
    const timer = setTimeout(reveal, 4000);
    return () => clearTimeout(timer);
  }, [reveal]);

  // 入口に近づいたら「入りますか？」。「いいえ」なら、離れるまで聞き直さない。
  const [near, setNear] = useState<PortalId | null>(null);
  const [declined, setDeclined] = useState<PortalId | null>(null);
  const [entering, setEntering] = useState(false);
  const asking = near && near !== declined ? portals.find((spec) => spec.id === near) : undefined;
  const onNear = useCallback((id: PortalId | null) => {
    setNear(id);
    if (!id) setDeclined(null);
  }, []);

  // 入口の名前を選んだら、道なりに歩いていく（着いたら「入りますか？」）。
  const walkToPortal = (id: PortalId) => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    if (!self) return;
    setDeclined(null);
    state.walkTo(routeToPortal(self, id));
    setPanel(null);
    setHintVisible(false);
  };

  // お店（#25）：前に立つと「お店に入りますか？」。はいで、お店の画面が開く（部屋へは移らない）。
  // 一度入ったら、上のボタンからも開けるようにする（この端末で覚える）。
  const [nearBuilding, setNearBuilding] = useState<BuildingId | null>(null);
  const [declinedBuilding, setDeclinedBuilding] = useState<BuildingId | null>(null);
  const [storeOpen, setStoreOpen] = useState(false);
  // みんなの水槽（#37）：前に立つと「水槽を見ますか？」。魚を押すとカード。
  const aquariumQuery = useQuery({ queryKey: ['plaza-aquarium'], queryFn: api.plazaAquarium });
  const [aquariumOpen, setAquariumOpen] = useState(false);
  const [fishCard, setFishCard] = useState<{
    section: AquariumSection;
    fish: DisplayedFish;
  } | null>(null);
  const [storeVisited, setStoreVisited] = useState(storeRemembered);
  const onNearBuilding = useCallback((id: BuildingId | null) => {
    setNearBuilding(id);
    if (!id) setDeclinedBuilding(null);
  }, []);
  const askingStore =
    nearBuilding === 'store' && declinedBuilding !== 'store' && !storeOpen && !asking;
  const askingAquarium =
    nearBuilding === 'aquarium' && declinedBuilding !== 'aquarium' && !aquariumOpen && !asking;
  // 噴水のそばの掲示板（#42）：トーナメントの募集と組み合わせ。
  const [boardOpen, setBoardOpen] = useState(false);
  const askingBoard =
    nearBuilding === 'board' && declinedBuilding !== 'board' && !boardOpen && !asking;
  const tournamentsQuery = useQuery({
    queryKey: ['plaza-tournaments'],
    queryFn: api.tournaments,
    staleTime: 60_000,
  });
  const boardPapers = (tournamentsQuery.data?.tournaments ?? []).filter((tournament) =>
    ['recruiting', 'decided', 'running'].includes(tournament.state),
  ).length;
  const openStore = () => {
    setStoreOpen(true);
    setPanel(null);
    if (!storeVisited) {
      setStoreVisited(true);
      try {
        localStorage.setItem(STORE_KEY, '1');
      } catch {
        // 覚えられなくても、お店の前に立てば開ける。
      }
    }
  };
  const walkToBuilding = (id: BuildingId) => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    if (!self) return;
    setDeclinedBuilding(null);
    state.walkTo(routeToBuilding(self, id));
    setPanel(null);
    setHintVisible(false);
  };

  // ベンチ（#39）：近くに空いている席があれば「座る」、座っていれば「立つ」。
  // 押すと席の前まで歩いて座る。歩こうとすると立ち上がる。
  const [nearSeat, setNearSeat] = useState<SeatRef | null>(null);
  const seated = state.seat !== null;
  const sitAt = (ref: SeatRef | null, full: string) => {
    if (!ref) {
      setNotice({ text: full, at: Date.now() });
      return;
    }
    state.goSit(ref);
    setPanel(null);
    setHintVisible(false);
  };
  const freeSeat = (ref: SeatRef) => !state.seatTaken(ref);
  const walkToBench = () => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    if (self) sitAt(nearestSeat(self, freeSeat), m.plaza_bench_full());
  };
  const onBench = (bench: number) => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    // もう座っているベンチなら、そのまま。
    if (!self || state.seat?.bench === bench) return;
    sitAt(nearestSeat(self, freeSeat, { bench }), m.plaza_bench_taken());
  };
  const standUp = () => {
    state.input.stand = true;
  };
  const deniedAt = state.seatDeniedAt;
  useEffect(() => {
    if (deniedAt) setNotice({ text: m.plaza_seat_taken(), at: Date.now() });
  }, [deniedAt]);

  // その人のカード（#41）：アバターか、いまいる人の一覧を押すと出る。対決の申し込みと、プレゼント。
  const [cardFor, setCardFor] = useState<string | null>(null);
  // ひろばの外（部屋・アバター作りなど）にいる、ログイン中の人にも申し込める。
  const elsewhere = online.filter(
    (user) => user.id !== state.selfId && !state.players.has(user.id),
  );
  const cardOnline = cardFor ? online.find((user) => user.id === cardFor) : undefined;
  const cardPlayer = cardFor
    ? (state.players.get(cardFor) ??
      (cardOnline
        ? {
            id: cardOnline.id,
            name: cardOnline.name,
            avatar: cardOnline.avatar,
            bubble: null,
            title: null,
            badges: [],
          }
        : undefined))
    : undefined;
  const [giftTo, setGiftTo] = useState<string | null>(null);
  const openCard = useCallback((id: string) => {
    setCardFor(id);
    setPanel(null);
    setHintVisible(false);
  }, []);
  // 自分の申し込みの残り時間（サーバーの時計で数える）。
  const [, tickDuel] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!outgoingDuel) return;
    const timer = setInterval(tickDuel, 1000);
    return () => clearInterval(timer);
  }, [outgoingDuel]);
  const duelLeft = outgoingDuel
    ? Math.max(0, Math.ceil((outgoingDuel.expiresAt - state.serverNow()) / 1000))
    : 0;
  // 申し込みが終わった（ことわられた・時間切れなど）。申し込んだ人に知らせる。
  const shownDuel = useRef(duelResult?.at ?? 0);
  useEffect(() => {
    if (!duelResult || duelResult.at <= shownDuel.current) return;
    shownDuel.current = duelResult.at;
    const { duel } = duelResult;
    if (duel.from.id !== state.selfId) return;
    const name = duel.to.name;
    const text =
      duel.state === 'declined'
        ? m.duel_declined({ name })
        : duel.state === 'expired'
          ? m.duel_expired({ name })
          : duel.state === 'busy'
            ? m.duel_busy({ name })
            : duel.state === 'offline'
              ? m.duel_offline({ name })
              : null;
    if (text) setNotice({ text, at: Date.now() });
  }, [duelResult, state]);

  // 噴水のおみくじ（#43）：噴水の近くで「コインを投げる」。今日の1回目で、おみくじが決まる。
  const [nearFountain, setNearFountain] = useState(false);
  const omikuji = useQuery({
    queryKey: ['plaza-omikuji'],
    queryFn: api.omikuji,
    staleTime: 60_000,
  });
  const [tossAt, setTossAt] = useState<number | null>(null);
  const [fortuneShown, setFortuneShown] = useState<{
    fortune: FortuneResult;
    repeat: boolean;
  } | null>(null);
  const toss = useMutation({
    mutationFn: api.throwCoin,
    onSuccess: (result) => {
      setTossAt(Date.now());
      // 投げる身ぶり（みんなの画面でも、手を振って見える）。
      emote('wave');
      setFortuneShown(null);
      setTimeout(() => setFortuneShown({ fortune: result.fortune, repeat: result.repeat }), 1100);
      queryClient.setQueryData<{ today: FortuneResult | null; price: number }>(
        ['plaza-omikuji'],
        (previous) => (previous ? { ...previous, today: result.fortune } : previous),
      );
    },
    onError: (error) =>
      setNotice({
        text: error instanceof ApiError ? error.message : m.board_error(),
        at: Date.now(),
      }),
  });
  useEffect(() => {
    if (!fortuneShown) return;
    const timer = setTimeout(() => setFortuneShown(null), 20_000);
    return () => clearTimeout(timer);
  }, [fortuneShown]);

  // おとものペット（#44）：ほかの人のペットを押すか、近くで「なでる」。自分のペットがなでられたら知らせる。
  const [nearPet, setNearPet] = useState<string | null>(null);
  const petLabel = (owner: string) => {
    const pet = state.players.get(owner)?.pet;
    if (!pet) return '';
    if (pet.name) return pet.name;
    const item = catalogItem(pet.item);
    return item ? catalogName(item) : '';
  };
  const patPet = (owner: string) => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    const spot = petSpots.get(owner);
    if (!self || !spot) return;
    if (Math.hypot(spot.x - self.x, spot.z - self.z) <= PAT_REACH - 0.5) {
      connection.send({ t: 'pat', owner });
      return;
    }
    // 遠ければ、そばまで歩いていく（着いたら「なでる」が出る）。
    state.walkTo([resolvePosition(spot.x + 0.6, spot.z + 0.6)]);
    setHintVisible(false);
  };
  const patted = state.patted;
  // biome-ignore lint/correctness/useExhaustiveDependencies: なでられた時だけ
  useEffect(() => {
    if (!patted || !state.selfId) return;
    setNotice({
      text: m.pet_patted({
        name: state.players.get(patted.by)?.name ?? '',
        pet: petLabel(state.selfId),
      }),
      at: Date.now(),
    });
  }, [patted]);

  const enter = async (game: GameId) => {
    setEntering(true);
    await cover();
    try {
      const room = await enterRoom(game);
      await navigate({ to: '/plaza/$game/$roomId', params: { game, roomId: room.id } });
    } catch {
      reveal();
      setEntering(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => setHintVisible(false), 9000);
    return () => clearTimeout(timer);
  }, []);

  if (!webgl) {
    return (
      <div className="grid h-dvh place-items-center bg-paper px-6 text-center text-muted">
        {m.plaza_no_webgl()}
      </div>
    );
  }

  return (
    <div
      ref={pageRef}
      className="plaza-page fixed inset-0 overflow-hidden"
      data-plaza-status={status}
      data-fireworks={show.occasion ?? 'none'}
      data-fireworks-live={show.live}
      data-avatar={avatar.data ? (avatar.data.saved ? 'saved' : 'none') : 'loading'}
      data-daily={dailyState}
      data-seated={seated}
      style={{ '--plaza-panel-bottom': `${panelBottom}px` } as CSSProperties}
    >
      <PlazaScene
        state={state}
        connection={connection}
        view={view}
        palette={palette}
        quality={quality}
        labels={labels}
        decor={decor}
        banners={{
          birthday: names ? m.plaza_birthday_banner({ names }) : null,
          newYear: m.plaza_newyear_banner(),
        }}
        crowned={crowned}
        weather={weather}
        fireworks={
          show.occasion !== null || setLive
            ? {
                clock,
                birthday,
                setAt: setLive && fireworks ? fireworks.at : null,
                calm,
                onBurst: countBurst,
              }
            : null
        }
        onTap={() => setHintVisible(false)}
        onNearPortal={onNear}
        onNearBuilding={onNearBuilding}
        aquarium={aquariumQuery.data?.sections ?? []}
        onAquariumFish={(section, fish) => setFishCard({ section, fish })}
        onBench={onBench}
        onNearSeat={setNearSeat}
        onPlayer={openCard}
        boardPapers={boardPapers}
        coinTossAt={tossAt}
        onNearFountain={setNearFountain}
        onPet={patPet}
        onNearPet={setNearPet}
      />
      <LabelLayer state={state} registry={labels} />

      {/* 左上：ひろばの名前と、いまいる人 */}
      <div
        ref={panelRef}
        className="pointer-events-none absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex max-w-[calc(100vw-1.5rem)] flex-col gap-2 md:top-[5.25rem] md:w-[19rem]"
      >
        {/* スマホでは下の身ぶり・スティックに重ならない高さまで。はみ出たら、この中で動かして見る。 */}
        <section className="glass pointer-events-auto max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top))-env(safe-area-inset-bottom)-10rem)] animate-rise-in overflow-y-auto overscroll-contain rounded-[22px] p-4 md:max-h-[calc(100dvh-7rem)]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow whitespace-nowrap">{m.plaza_eyebrow()}</p>
              <h1 className="serif mt-1 whitespace-nowrap text-2xl leading-tight text-ink">
                {m.plaza_title()}
              </h1>
              {decor && SeasonIcon && (
                <p
                  className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted"
                  data-testid="plaza-decor"
                  data-season={decor.season}
                  data-new-year={decor.newYear}
                  data-evening={decor.evening}
                >
                  <span className="flex items-center gap-1 whitespace-nowrap rounded-full bg-sunken/70 px-2 py-0.5">
                    <SeasonIcon className="size-3.5 text-accent" aria-hidden />
                    {seasonLabel[decor.season]()}
                  </span>
                  {decor.newYear && (
                    <span className="flex items-center gap-1 whitespace-nowrap rounded-full bg-sunken/70 px-2 py-0.5">
                      <Sparkles className="size-3.5 text-accent" aria-hidden />
                      {m.plaza_new_year()}
                    </span>
                  )}
                </p>
              )}
              {names && (
                <p
                  className="mt-2 flex items-start gap-1.5 text-sm leading-snug text-ink"
                  data-testid="plaza-birthday"
                >
                  <Cake className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                  <span className="break-keep [overflow-wrap:anywhere]">
                    {m.plaza_birthday_today({ names })}
                  </span>
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <CoinBadge
                open={panel === 'coins'}
                onToggle={() => setPanel((value) => (value === 'coins' ? null : 'coins'))}
              />
              <button
                type="button"
                onClick={() => setPanel((value) => (value === 'people' ? null : 'people'))}
                aria-expanded={panel === 'people'}
                data-tour="plaza-people"
                className="flex items-center gap-2 whitespace-nowrap rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
              >
                <span className="flex -space-x-1.5" aria-hidden>
                  {players.slice(0, 5).map((player) => (
                    <span
                      key={player.id}
                      className="size-4 rounded-full ring-2 ring-[var(--color-surface)]"
                      style={{ background: avatarColor(player.avatar) }}
                    />
                  ))}
                </span>
                <Users className="size-3.5" aria-hidden />
                <span data-testid="plaza-count">{m.plaza_count({ count: players.length })}</span>
              </button>
              <button
                type="button"
                onClick={() => setPanel((value) => (value === 'places' ? null : 'places'))}
                aria-expanded={panel === 'places'}
                data-tour="plaza-places"
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
              >
                <Gamepad2 className="size-3.5" aria-hidden />
                {m.plaza_places()}
              </button>
              <button
                type="button"
                onClick={() => setGiftOpen(true)}
                data-testid="gift-button"
                data-tour="plaza-gift"
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
              >
                <Gift className="size-3.5" aria-hidden />
                {m.gift_button()}
              </button>
              <button
                type="button"
                onClick={() => setPanel((value) => (value === 'bag' ? null : 'bag'))}
                aria-expanded={panel === 'bag'}
                data-testid="bag-button"
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
              >
                <Backpack className="size-3.5" aria-hidden />
                {m.bag_button()}
              </button>
              <Link
                to="/plaza/avatar"
                data-tour="plaza-avatar"
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
              >
                <Shirt className="size-3.5" aria-hidden />
                {m.plaza_avatar_button()}
              </Link>
              {/* スマホでは上の棒がないので、ここから受信箱を開く（#31）。 */}
              <NoticeBell
                label
                testId="plaza-notice-bell"
                iconClassName="size-3.5"
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-sunken/70 hover:text-ink md:hidden"
              />
              <Link
                to="/plaza/achievements"
                data-testid="achievements-button"
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
              >
                <Trophy className="size-3.5" aria-hidden />
                {m.plaza_achievements_button()}
              </Link>
              {storeVisited && (
                <button
                  type="button"
                  onClick={openStore}
                  data-testid="store-button"
                  className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
                >
                  <Store className="size-3.5" aria-hidden />
                  {m.store_button()}
                </button>
              )}
            </div>
          </div>
          {effect && (
            <EffectBanner
              effect={effect}
              now={Date.now() + serverOffset}
              canCancel={isOwner}
              dateOverride={dateOverride}
            />
          )}
          {dateOverride && (
            <div
              className="mt-3 flex flex-wrap items-center gap-1 border-t border-line pt-2 text-xs text-muted"
              data-testid="plaza-date-switch"
            >
              <span className="mr-1 whitespace-nowrap">
                {decor ? m.plaza_decor_override({ date: decor.date }) : m.plaza_decor_try()}
              </span>
              {trialDates(new Date().getFullYear()).map((trial) => (
                <Link
                  key={trial.date}
                  to="/plaza"
                  search={{ date: trial.date }}
                  replace
                  className={cn(
                    'rounded-full px-2 py-0.5 transition-colors hover:bg-sunken/70 hover:text-ink',
                    dateOverride === trial.date && 'bg-accent-soft text-accent',
                  )}
                >
                  {trial.label()}
                </Link>
              ))}
              <Link
                to="/plaza"
                search={{ date: undefined }}
                replace
                className="rounded-full px-2 py-0.5 underline-offset-2 hover:underline"
              >
                {m.plaza_decor_reset()}
              </Link>
            </div>
          )}
          {panel === 'places' && (
            <ul
              className="mt-3 flex flex-col gap-0.5 border-t border-line pt-2"
              data-tour="plaza-places-list"
            >
              {portals.map((spec) => (
                <li key={spec.id}>
                  <button
                    type="button"
                    onClick={() => walkToPortal(spec.id)}
                    aria-label={m.plaza_walk_to({ name: portalName(spec.id) })}
                    data-testid={`walk-${spec.id}`}
                    className="flex w-full items-center gap-2 rounded-[12px] px-2 py-1.5 text-left text-sm text-ink transition-colors hover:bg-sunken/70"
                  >
                    {spec.game ? (
                      <Gamepad2 className="size-4 shrink-0 text-accent" aria-hidden />
                    ) : (
                      <Hourglass className="size-4 shrink-0 text-subtle" aria-hidden />
                    )}
                    <span className="truncate">{portalName(spec.id)}</span>
                    {!spec.game && (
                      <span className="ml-auto shrink-0 text-xs text-subtle">
                        {m.portal_soon()}
                      </span>
                    )}
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => walkToBuilding('store')}
                  aria-label={m.plaza_walk_to({ name: m.store_name() })}
                  data-testid="walk-store"
                  className="flex w-full items-center gap-2 rounded-[12px] px-2 py-1.5 text-left text-sm text-ink transition-colors hover:bg-sunken/70"
                >
                  <Store className="size-4 shrink-0 text-accent" aria-hidden />
                  <span className="truncate">{m.store_name()}</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => walkToBuilding('aquarium')}
                  aria-label={m.plaza_walk_to({ name: m.aquarium_name() })}
                  data-testid="walk-aquarium"
                  className="flex w-full items-center gap-2 rounded-[12px] px-2 py-1.5 text-left text-sm text-ink transition-colors hover:bg-sunken/70"
                >
                  <Fish className="size-4 shrink-0 text-accent" aria-hidden />
                  <span className="truncate">{m.aquarium_name()}</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => walkToBuilding('board')}
                  aria-label={m.plaza_walk_to({ name: m.board_name() })}
                  data-testid="walk-board"
                  className="flex w-full items-center gap-2 rounded-[12px] px-2 py-1.5 text-left text-sm text-ink transition-colors hover:bg-sunken/70"
                >
                  <ClipboardList className="size-4 shrink-0 text-accent" aria-hidden />
                  <span className="truncate">{m.board_name()}</span>
                  {boardPapers > 0 && (
                    <span className="ml-auto shrink-0 rounded-full bg-accent-soft px-1.5 text-xs tabular-nums text-accent">
                      {boardPapers}
                    </span>
                  )}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
                    if (!self) return;
                    state.walkTo(routeToFountain(self));
                    setPanel(null);
                    setHintVisible(false);
                  }}
                  data-testid="walk-fountain"
                  className="flex w-full items-center gap-2 rounded-[12px] px-2 py-1.5 text-left text-sm text-ink transition-colors hover:bg-sunken/70"
                >
                  <Coins className="size-4 shrink-0 text-accent" aria-hidden />
                  <span className="truncate">{m.plaza_walk_fountain()}</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={walkToBench}
                  data-testid="walk-bench"
                  className="flex w-full items-center gap-2 rounded-[12px] px-2 py-1.5 text-left text-sm text-ink transition-colors hover:bg-sunken/70"
                >
                  <Armchair className="size-4 shrink-0 text-accent" aria-hidden />
                  <span className="truncate">{m.plaza_walk_bench()}</span>
                </button>
              </li>
            </ul>
          )}
          {panel === 'coins' && <CoinPanel />}
          {panel === 'bag' && (
            <BagPanel
              canCancel={isOwner}
              dateOverride={dateOverride}
              onNotice={(text) => {
                // 使ったら一覧を閉じて、変わった景色を見せる。
                setPanel(null);
                setHintVisible(false);
                if (text) setNotice({ text, at: Date.now() });
              }}
            />
          )}
          {panel === 'people' && (
            <ul className="mt-3 flex max-h-56 flex-col gap-1 overflow-y-auto border-t border-line pt-2">
              {players.map((player) => (
                <li key={player.id}>
                  {/* ほかの人を押すと、その人のカード（対決・プレゼント、#41）。 */}
                  <button
                    type="button"
                    disabled={player.id === state.selfId}
                    onClick={() => openCard(player.id)}
                    data-testid="plaza-person"
                    data-player={player.id}
                    className="flex w-full items-center gap-2 rounded-[10px] px-1 py-1 text-left text-sm text-ink transition-colors enabled:hover:bg-sunken/70"
                  >
                    <span
                      className="size-3 shrink-0 rounded-full"
                      style={{ background: avatarColor(player.avatar) }}
                      aria-hidden
                    />
                    <span className="truncate">{player.name}</span>
                    {player.id === state.selfId && (
                      <span className="ml-auto shrink-0 text-xs text-subtle">{m.plaza_you()}</span>
                    )}
                  </button>
                </li>
              ))}
              {elsewhere.length > 0 && (
                <li className="mt-1 px-1 text-xs text-muted">{m.plaza_elsewhere()}</li>
              )}
              {elsewhere.map((user) => (
                <li key={user.id}>
                  <button
                    type="button"
                    onClick={() => openCard(user.id)}
                    data-testid="plaza-person"
                    data-player={user.id}
                    className="flex w-full items-center gap-2 rounded-[10px] px-1 py-1 text-left text-sm text-ink transition-colors hover:bg-sunken/70"
                  >
                    <span
                      className="size-3 shrink-0 rounded-full opacity-60"
                      style={{ background: avatarColor(user.avatar) }}
                      aria-hidden
                    />
                    <span className="truncate">{user.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-subtle">
                      {user.where === 'room' && user.game
                        ? user.playing
                          ? m.plaza_person_playing({ game: gameNameOf(user.game) })
                          : m.plaza_person_room({ game: gameNameOf(user.game) })
                        : m.plaza_person_away()}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* 上の真ん中：つながり具合 */}
      {status !== 'open' && (
        <div className="pointer-events-none absolute inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex justify-center md:top-5">
          <div
            role="status"
            className="glass pointer-events-auto flex items-center gap-3 rounded-full py-2 pl-4 pr-2 text-sm text-ink"
          >
            {status === 'replaced' ? (
              <>
                <span>{m.plaza_replaced()}</span>
                <Button size="sm" onClick={() => connection.takeOver()}>
                  <RefreshCw className="size-3.5" aria-hidden />
                  {m.plaza_take_over()}
                </Button>
              </>
            ) : (
              <>
                <Spinner className="size-4" />
                <span className="pr-2">
                  {status === 'reconnecting' ? m.plaza_reconnecting() : m.plaza_connecting()}
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* 下の真ん中：はじめての人への案内 */}
      <p
        className={cn(
          'glass pointer-events-none absolute bottom-[calc(6.25rem+env(safe-area-inset-bottom))] left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-2 text-xs text-ink transition-opacity duration-700 md:bottom-6',
          hintVisible && status === 'open' && !showPrompt && panel === null
            ? 'opacity-100'
            : 'opacity-0',
          coarse && 'bottom-auto top-[calc(var(--plaza-panel-bottom)+0.5rem)]',
        )}
      >
        {coarse ? m.plaza_hint_touch() : m.plaza_hint_desktop()}
      </p>

      {notice && (
        <p
          key={notice.at}
          role="status"
          data-testid="plaza-notice"
          className={cn(
            'glass pointer-events-none absolute bottom-[calc(6.25rem+env(safe-area-inset-bottom))] left-1/2 z-20 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 animate-rise-in rounded-[18px] px-4 py-2 text-center text-sm text-ink md:bottom-6',
            coarse && 'bottom-auto top-[calc(var(--plaza-panel-bottom)+0.5rem)]',
          )}
        >
          {notice.text}
        </p>
      )}

      {stamp && (
        <StampCard status={stamp.status} claimed={stamp.claimed} onClose={() => setStamp(null)} />
      )}

      {/* 大みそかのカウントダウンと「あけましておめでとう」（#40）。 */}
      {show.countdown !== null && (
        <div
          className="pointer-events-none absolute inset-x-0 top-[16vh] z-20 flex justify-center px-6 md:top-[18vh]"
          data-testid="new-year-countdown"
          data-count={show.countdown}
        >
          {show.countdown > 0 ? (
            <span
              key={show.countdown}
              aria-hidden
              className="serif animate-count-pop text-[8rem] leading-none text-white [text-shadow:0_4px_28px_rgb(0_0_0/0.45)] md:text-[11rem]"
            >
              {show.countdown}
            </span>
          ) : (
            <p
              role="status"
              className="serif animate-pop-in text-center text-5xl leading-tight text-white [text-shadow:0_4px_28px_rgb(0_0_0/0.45)] md:text-6xl"
            >
              {m.plaza_happy_new_year()}
            </p>
          )}
        </div>
      )}

      {/* 花火を見上げる（#40）。見上げたままなら、合間にも出しておく（やめられるように）。 */}
      {(show.live || lookUp) && (
        <button
          type="button"
          onClick={() => setLookUp((value) => !value)}
          aria-pressed={lookUp}
          data-testid="fireworks-look"
          className="glass absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex animate-rise-in items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-ink shadow-float md:right-6 md:top-[5.25rem]"
        >
          <Sparkles className="size-4 text-accent" aria-hidden />
          {lookUp ? m.fireworks_look_down() : m.fireworks_look_up()}
        </button>
      )}

      {showPrompt && !asking && !storeOpen && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(var(--plaza-panel-bottom)+0.75rem)] z-30 flex justify-center px-4 md:top-[5.25rem]">
          <div
            className="glass pointer-events-auto w-full max-w-sm animate-rise-in rounded-[24px] p-5 text-center"
            data-tour-block
          >
            <p className="serif text-xl text-ink">{m.plaza_avatar_prompt_title()}</p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{m.plaza_avatar_prompt()}</p>
            <div className="mt-4 flex justify-center gap-2">
              <Button
                variant="quiet"
                onClick={() => {
                  setPromptHidden(true);
                  try {
                    localStorage.setItem(PROMPT_KEY, 'later');
                  } catch {
                    // 残せなくても、この画面では閉じる。
                  }
                }}
              >
                {m.plaza_avatar_prompt_later()}
              </Button>
              <Button asChild>
                <Link to="/plaza/avatar">{m.plaza_avatar_prompt_make()}</Link>
              </Button>
            </div>
          </div>
        </div>
      )}

      {myGifts[0] && !asking && !revealed && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(10.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 md:bottom-24">
          <div
            role="alertdialog"
            aria-label={m.gift_waiting()}
            data-testid="gift-waiting"
            data-tour-block
            className="glass pointer-events-auto flex w-full max-w-sm animate-rise-in items-center gap-3 rounded-[22px] p-3 pl-4"
          >
            <span className="grid size-10 shrink-0 animate-bounce-once place-items-center rounded-full bg-accent-soft text-accent">
              <Gift className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink">{m.gift_waiting()}</p>
              <p className="truncate text-xs text-muted">
                {m.gift_from({ name: myGifts[0].gift.from.name })}
                {myGifts[0].gift.message && ` ${m.quoted({ text: myGifts[0].gift.message })}`}
              </p>
            </div>
            <Button
              size="sm"
              variant="primary"
              disabled={openGift.isPending}
              onClick={() => openGift.mutate(myGifts[0]!)}
              data-testid="gift-open"
            >
              {m.gift_open_here()}
            </Button>
          </div>
        </div>
      )}

      {revealed && (
        <GiftReveal
          itemId={revealed.item}
          from={revealed.from}
          message={revealed.message}
          onWear={() => {
            wear.mutate(revealed.item);
            setRevealed(null);
          }}
          onClose={() => setRevealed(null)}
        />
      )}

      <GiftSheet
        open={giftOpen}
        onOpenChange={(open) => {
          setGiftOpen(open);
          if (!open) setGiftTo(null);
        }}
        online={new Set(online.filter((user) => user.where === 'plaza').map((user) => user.id))}
        initialTo={giftTo}
      />

      {cardPlayer && (
        <PlayerCard
          key={cardPlayer.id}
          player={cardPlayer}
          playing={online.some((user) => user.id === cardPlayer.id && user.playing)}
          pending={outgoingDuel?.to.id === cardPlayer.id}
          onChallenge={(game) => {
            challenge(cardPlayer.id, game);
            setCardFor(null);
          }}
          onGift={() => {
            setGiftTo(cardPlayer.id);
            setGiftOpen(true);
            setCardFor(null);
          }}
          onClose={() => setCardFor(null)}
        />
      )}

      {/* 対決を申し込んで、返事を待っているところ（#41）。 */}
      {outgoingDuel && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(var(--plaza-panel-bottom)+0.75rem)] z-30 flex justify-center px-4 md:top-[5.25rem]">
          <div
            role="status"
            data-testid="duel-waiting"
            className="glass pointer-events-auto flex max-w-md animate-rise-in items-center gap-3 rounded-full py-2 pl-4 pr-2 text-sm text-ink"
          >
            <Spinner className="size-4 shrink-0" />
            <span className="min-w-0">
              {m.duel_waiting({
                name: outgoingDuel.to.name,
                game: duelGameName(outgoingDuel.game),
                seconds: duelLeft,
              })}
            </span>
            <Button size="sm" variant="quiet" data-testid="duel-cancel" onClick={cancelDuel}>
              {m.duel_cancel()}
            </Button>
          </div>
        </div>
      )}

      {asking && !entering && (
        <PortalDialog
          spec={asking}
          onYes={() => asking.game && void enter(asking.game)}
          onNo={() => setDeclined(asking.id)}
        />
      )}

      {askingStore && <StoreDialog onYes={openStore} onNo={() => setDeclinedBuilding('store')} />}
      {askingAquarium && (
        <AquariumDialog
          onYes={() => {
            setAquariumOpen(true);
            setPanel(null);
          }}
          onNo={() => setDeclinedBuilding('aquarium')}
        />
      )}
      {askingBoard && (
        <BoardDialog
          onYes={() => {
            setBoardOpen(true);
            setPanel(null);
          }}
          onNo={() => setDeclinedBuilding('board')}
        />
      )}
      <BoardSheet
        open={boardOpen}
        onOpenChange={setBoardOpen}
        compact={coarse || typeof window === 'undefined' || window.innerWidth < 768}
        me={me}
      />
      <AquariumSheet
        open={aquariumOpen}
        onOpenChange={setAquariumOpen}
        compact={coarse || typeof window === 'undefined' || window.innerWidth < 768}
      />
      {fortuneShown && (
        <FortuneCard
          fortune={fortuneShown.fortune}
          repeat={fortuneShown.repeat}
          onClose={() => setFortuneShown(null)}
        />
      )}
      {fishCard && (
        <AquariumFishCard
          section={fishCard.section}
          fish={fishCard.fish}
          onClose={() => setFishCard(null)}
        />
      )}
      {storeOpen && (
        <StoreSheet
          avatar={avatar.data?.avatar ?? null}
          online={new Set(online.filter((user) => user.where === 'plaza').map((user) => user.id))}
          dateOverride={dateOverride}
          onClose={() => setStoreOpen(false)}
        />
      )}

      <EmoteBar onEmote={emote}>
        {nearPet && !seated && (
          <button
            type="button"
            onClick={() => patPet(nearPet)}
            data-testid="pet-pat"
            className="glass flex h-12 max-w-[11rem] animate-rise-in items-center gap-2 rounded-full pl-3.5 pr-4 text-sm font-medium text-ink shadow-float transition-transform active:scale-95 [&_svg]:size-5"
          >
            <PawPrint className="shrink-0 text-accent" aria-hidden />
            <span className="truncate">{m.pet_pat({ name: petLabel(nearPet) })}</span>
          </button>
        )}
        {nearFountain && !seated && (
          <button
            type="button"
            onClick={() => toss.mutate()}
            disabled={toss.isPending}
            data-testid="fountain-toss"
            className="glass flex h-12 animate-rise-in items-center gap-2 rounded-full pl-3.5 pr-4 text-sm font-medium text-ink shadow-float transition-transform active:scale-95 disabled:opacity-60 [&_svg]:size-5"
          >
            <Coins className="text-[#c9971c]" aria-hidden />
            {m.plaza_toss_coin({ price: omikuji.data?.price ?? 10 })}
          </button>
        )}
        {(seated || nearSeat) && (
          <button
            type="button"
            onClick={seated ? standUp : () => sitAt(nearSeat, m.plaza_bench_taken())}
            data-testid={seated ? 'plaza-stand' : 'plaza-sit'}
            className="glass flex h-12 animate-rise-in items-center gap-2 rounded-full pl-3.5 pr-4 text-sm font-medium text-ink shadow-float transition-transform active:scale-95 [&_svg]:size-5"
          >
            {seated ? (
              <PersonStanding className="text-accent" aria-hidden />
            ) : (
              <Armchair className="text-accent" aria-hidden />
            )}
            {seated ? m.plaza_stand() : m.plaza_sit()}
          </button>
        )}
        <BubbleEditor
          current={state.selfId ? (state.players.get(state.selfId)?.bubble ?? null) : null}
          onSend={(text) => connection.send({ t: 'bubble', text })}
        />
      </EmoteBar>
      {/* 一覧を開いているあいだは歩かないので、スマホのスティックは引っ込める（一覧と重なるため）。 */}
      {coarse && panel === null && <Joystick state={state} />}
    </div>
  );
}
