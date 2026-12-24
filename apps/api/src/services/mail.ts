import type { Locale } from '@family-tree/shared';
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../env.js';
import { logger } from '../logger.js';

let transporter: Transporter | null = null;

function getTransport(): Transporter {
  if (transporter) return transporter;
  const config = env();
  transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    auth: config.SMTP_USER
      ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD ?? '' }
      : undefined,
  });
  return transporter;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** SMTP_HOST を空にすると、メールなしで動く（招待と再設定は、リンクを手で渡す）。 */
export function mailEnabled(): boolean {
  return env().SMTP_HOST.trim() !== '';
}

export async function sendMail(message: MailMessage): Promise<void> {
  if (!mailEnabled()) {
    logger.info({ subject: message.subject }, 'メールの設定がないので、送りませんでした');
    return;
  }
  try {
    await getTransport().sendMail({ from: env().MAIL_FROM, ...message });
    logger.info({ to: message.to, subject: message.subject }, 'メールを送信しました');
  } catch (error) {
    logger.error({ err: error, to: message.to }, 'メールの送信に失敗しました');
    throw error;
  }
}

/** トーナメントの開催決定（#42）のメールに入れること。 */
export interface TournamentMail {
  game: 'checkers' | 'chess';
  startsAt: Date;
  mode: 'gathering' | 'deadline';
  /** それぞれ遊ぶときの、1回戦ごとの期限（時間）。 */
  hours: number;
  entrants: string[];
  url: string;
}

/** 日時は、いまはひろばの時計（日本時間）で書く。地域の時刻は #38 で。 */
function tournamentWhen(locale: Locale, at: Date): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Asia/Tokyo',
  }).format(at);
}

function listOf(locale: Locale, names: string[]): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(names);
}

const tournamentGames = {
  ja: { checkers: 'チェッカー', chess: 'チェス' },
  en: { checkers: 'Checkers', chess: 'Chess' },
  ru: { checkers: 'Шашки', chess: 'Шахматы' },
} as const;

/** 受信者の言語でメールを組み立てる（要件 6章）。 */
const templates = {
  ja: {
    invitation: (familyName: string, url: string, inviter: string) => ({
      subject: `${familyName}への招待`,
      text: [
        `${inviter}さんから${familyName}への招待が届いています。`,
        '',
        '次のリンクから登録してください（7日間有効）。',
        url,
        '',
        '心当たりがない場合は、このメールを捨ててください。',
      ].join('\n'),
    }),
    reset: (familyName: string, url: string, code: string) => ({
      subject: `${familyName}のパスワード再設定`,
      text: [
        'パスワードの再設定を受け付けました。',
        '',
        '次のリンクから新しいパスワードを設定してください（30分間有効・1回限り）。',
        url,
        '',
        `別の端末で開く場合は、この6桁のコードを入力してください： ${code}`,
        '',
        '心当たりがない場合は、このメールを捨ててください。パスワードは変わりません。',
      ].join('\n'),
    }),
    anniversary: (familyName: string, lines: string[]) => ({
      subject: `${familyName}：今日の記念日`,
      text: ['今日は次の記念日です。', '', ...lines].join('\n'),
    }),
    backupFailed: (familyName: string, reason: string) => ({
      subject: `${familyName}：バックアップに失敗しました`,
      text: ['自動バックアップに失敗しました。', '', reason].join('\n'),
    }),
    tournamentDecided: (familyName: string, info: TournamentMail) => ({
      subject: `${familyName}：トーナメントの開催が決まりました（${tournamentGames.ja[info.game]}）`,
      text: [
        'ひろばの掲示板のトーナメントに、参加する人がそろいました。開催が決まりました。',
        '',
        `ゲーム：${tournamentGames.ja[info.game]}`,
        `日時：${tournamentWhen('ja', info.startsAt)}（日本時間）`,
        `進め方：${
          info.mode === 'gathering'
            ? 'この日時に、みんなで集まって遊びます'
            : `この日時から、1回戦ごとに${info.hours}時間以内に、それぞれ遊びます`
        }`,
        `参加する人：${listOf(
          'ja',
          info.entrants.map((name) => `${name}さん`),
        )}`,
        '',
        'ひろばの噴水のそばの掲示板から、自分の試合の部屋に入れます。',
        info.url,
        '',
        'このお知らせを止めるときは、設定の「ひろばのお知らせをメールで受け取る」を切ってください（参加する人には届きます）。',
      ].join('\n'),
    }),
  },
  ru: {
    invitation: (familyName: string, url: string, inviter: string) => ({
      subject: `Приглашение в «${familyName}»`,
      text: [
        `${inviter} приглашает вас в «${familyName}».`,
        '',
        'Перейдите по ссылке, чтобы создать учётную запись (действует 7 дней).',
        url,
        '',
        'Если вы этого не ждали, просто не отвечайте на письмо.',
      ].join('\n'),
    }),
    reset: (familyName: string, url: string, code: string) => ({
      subject: `Сброс пароля в «${familyName}»`,
      text: [
        'Мы получили запрос на смену пароля.',
        '',
        'Перейдите по ссылке, чтобы задать новый (30 минут, одноразовая).',
        url,
        '',
        `Чтобы продолжить на другом устройстве, введите шестизначный код: ${code}`,
        '',
        'Если вы не запрашивали смену, не отвечайте — пароль останется прежним.',
      ].join('\n'),
    }),
    anniversary: (familyName: string, lines: string[]) => ({
      subject: `${familyName}: сегодняшние даты`,
      text: ['Сегодня мы вспоминаем:', '', ...lines].join('\n'),
    }),
    backupFailed: (familyName: string, reason: string) => ({
      subject: `${familyName}: не удалось создать резервную копию`,
      text: ['Запланированная резервная копия не создана.', '', reason].join('\n'),
    }),
    tournamentDecided: (familyName: string, info: TournamentMail) => ({
      subject: `${familyName}: турнир состоится (${tournamentGames.ru[info.game]})`,
      text: [
        'Для турнира с доски объявлений на площади набралось достаточно участников. Турнир состоится.',
        '',
        `Игра: ${tournamentGames.ru[info.game]}`,
        `Когда: ${tournamentWhen('ru', info.startsAt)} (по японскому времени)`,
        `Как играем: ${
          info.mode === 'gathering'
            ? 'собираемся все вместе в это время'
            : `с этого времени каждый круг нужно сыграть в течение ${info.hours} ч`
        }`,
        `Участники: ${listOf('ru', info.entrants)}`,
        '',
        'Войти в комнату своего матча можно с доски объявлений у фонтана на площади.',
        info.url,
        '',
        'Чтобы не получать такие письма, выключите в настройках «Письма о новостях площади» (участникам письмо придёт всё равно).',
      ].join('\n'),
    }),
  },
  en: {
    invitation: (familyName: string, url: string, inviter: string) => ({
      subject: `Invitation to ${familyName}`,
      text: [
        `${inviter} invited you to ${familyName}.`,
        '',
        'Use the link below to create your account (valid for 7 days).',
        url,
        '',
        'If you were not expecting this, you can ignore this email.',
      ].join('\n'),
    }),
    reset: (familyName: string, url: string, code: string) => ({
      subject: `Reset your ${familyName} password`,
      text: [
        'We received a request to reset your password.',
        '',
        'Use the link below to choose a new one (valid for 30 minutes, single use).',
        url,
        '',
        `To continue on another device, enter this 6-digit code: ${code}`,
        '',
        'If you did not request this, ignore this email. Your password stays the same.',
      ].join('\n'),
    }),
    anniversary: (familyName: string, lines: string[]) => ({
      subject: `${familyName}: anniversaries today`,
      text: ['Today we remember:', '', ...lines].join('\n'),
    }),
    backupFailed: (familyName: string, reason: string) => ({
      subject: `${familyName}: backup failed`,
      text: ['The scheduled backup did not complete.', '', reason].join('\n'),
    }),
    tournamentDecided: (familyName: string, info: TournamentMail) => ({
      subject: `${familyName}: a tournament is on (${tournamentGames.en[info.game]})`,
      text: [
        'Enough people signed up for a tournament on the plaza board, so it’s going ahead.',
        '',
        `Game: ${tournamentGames.en[info.game]}`,
        `When: ${tournamentWhen('en', info.startsAt)} (Japan time)`,
        `How: ${
          info.mode === 'gathering'
            ? 'everyone meets up at this time to play'
            : `from this time, play each round within ${info.hours} hours`
        }`,
        `Players: ${listOf('en', info.entrants)}`,
        '',
        'Go to the board by the fountain in the plaza to enter your match room.',
        info.url,
        '',
        'To stop these emails, turn off “Plaza news by email” in Settings (players still get this one).',
      ].join('\n'),
    }),
  },
} as const;

export function mailTemplates(locale: Locale) {
  return templates[locale] ?? templates.ja;
}
