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

export async function sendMail(message: MailMessage): Promise<void> {
  try {
    await getTransport().sendMail({ from: env().MAIL_FROM, ...message });
    logger.info({ to: message.to, subject: message.subject }, 'メールを送信しました');
  } catch (error) {
    logger.error({ err: error, to: message.to }, 'メールの送信に失敗しました');
    throw error;
  }
}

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
  },
} as const;

export function mailTemplates(locale: Locale) {
  return templates[locale] ?? templates.ja;
}
