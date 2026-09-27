/**
 * 噴水のおみくじ（rnakaa/family-tree#43）。噴水にコインを投げて願いごとをする。
 * おみくじの結果が決まるのは、その日（日本時間）の1回目だけ。2回目からは願いごとだけ。
 * 結果で、その日だけの小さなおまけ（釣りで、めずらしい魚が少しだけ出やすい）がつく。
 */

export const fortunes = ['daikichi', 'chukichi', 'shokichi', 'kichi', 'suekichi', 'kyo'] as const;
/** 大吉・中吉・小吉・吉・末吉・凶。 */
export type Fortune = (typeof fortunes)[number];

interface Text {
  ja: string;
  en: string;
  ru: string;
}

const t = (ja: string, en: string, ru: string): Text => ({ ja, en, ru });

/** 出やすさ（%）。 */
export const fortuneOdds: Record<Fortune, number> = {
  daikichi: 16,
  chukichi: 20,
  shokichi: 20,
  kichi: 22,
  suekichi: 14,
  kyo: 8,
};

/**
 * その日だけの、釣りのおまけ（場所のめずらしさに足す。遠くへ投げるより、ずっと小さい）。
 * 強すぎないように、大吉でも、めずらしい魚が少し出やすくなるくらい（#21）。
 */
export const fortuneLuck: Record<Fortune, number> = {
  daikichi: 0.15,
  chukichi: 0.08,
  shokichi: 0.04,
  kichi: 0,
  suekichi: 0,
  kyo: 0,
};

export const fortuneNames: Record<Fortune, Text> = {
  daikichi: t('大吉', 'Great blessing', 'Большая удача'),
  chukichi: t('中吉', 'Good blessing', 'Средняя удача'),
  shokichi: t('小吉', 'Small blessing', 'Маленькая удача'),
  kichi: t('吉', 'Blessing', 'Удача'),
  suekichi: t('末吉', 'Blessing to come', 'Удача впереди'),
  kyo: t('凶', 'Take it easy', 'Будьте бережны'),
};

/** ひとこと。かわいく、前向きに（凶でも）。どの言語も、それぞれ24通り。 */
export const fortuneMessages: Record<Fortune, Text[]> = {
  daikichi: [
    t(
      'きらきらの一日！やってみたかったことを、はじめてみよう',
      'A sparkly day! Start that thing you’ve been wanting to try.',
      'Сияющий день! Начните то, о чём давно мечтали.',
    ),
    t(
      'うれしい知らせが、とどきそう。家族に笑顔を分けてね',
      'Good news may be on its way. Share your smile with the family.',
      'Похоже, скоро хорошие новости. Поделитесь улыбкой с семьёй.',
    ),
    t(
      '今日はなにをしても、うまくいく日。釣りにも出かけてみては？',
      'Everything goes your way today. Why not go fishing?',
      'Сегодня всё получается. Может, сходить на рыбалку?',
    ),
    t(
      'ねがいごとが、ぐっと近づいたよ',
      'Your wish just got a whole lot closer.',
      'Ваше желание стало гораздо ближе.',
    ),
  ],
  chukichi: [
    t(
      'いい風がふいています。思いきって声をかけてみよう',
      'A good breeze is blowing. Go ahead and say hello.',
      'Дует добрый ветер. Смело заговорите с кем-нибудь.',
    ),
    t(
      'ちいさな幸せが、あちこちに。見つけたら数えてみて',
      'Little joys are everywhere today. Count them as you find them.',
      'Маленькие радости повсюду. Считайте их, когда найдёте.',
    ),
    t(
      'がんばったぶん、ちゃんと返ってくる日',
      'Your effort pays you back today.',
      'Сегодня ваши старания окупятся.',
    ),
    t(
      'だれかといっしょだと、もっと楽しくなるよ',
      'Things get even more fun with someone by your side.',
      'Вместе с кем-то будет ещё веселее.',
    ),
  ],
  shokichi: [
    t(
      'おだやかな一日。お気に入りの場所で、ひとやすみ',
      'A gentle day. Take a break in your favorite spot.',
      'Спокойный день. Отдохните в любимом месте.',
    ),
    t(
      'こつこつが、いちばんの近道',
      'Little by little is the quickest way.',
      'Понемногу — самый короткий путь.',
    ),
    t(
      'あたたかい飲みものが、幸せを連れてくる',
      'A warm drink brings a little happiness.',
      'Тёплый напиток принесёт немного счастья.',
    ),
    t(
      'ひとつ「ありがとう」を言うと、いいことがあるかも',
      'Say one “thank you” and something nice may follow.',
      'Скажите одно «спасибо» — и может случиться что-то хорошее.',
    ),
  ],
  kichi: [
    t(
      'いつもどおりが、いちばん。のびのびいこう',
      'Just as usual is best. Take it easy and enjoy.',
      'Как обычно — лучше всего. Не спешите и радуйтесь.',
    ),
    t(
      '空を見上げると、いいことに気づけそう',
      'Look up at the sky — you might notice something nice.',
      'Посмотрите на небо — может, заметите что-то хорошее.',
    ),
    t(
      '昔の写真を見ると、心がぽかぽかするよ',
      'Old photos will warm your heart today.',
      'Старые фотографии сегодня согреют душу.',
    ),
    t(
      'ゆっくり歩くと、新しい発見があるかも',
      'Walk slowly and you may discover something new.',
      'Идите не спеша — может, откроете что-то новое.',
    ),
  ],
  suekichi: [
    t(
      'あとから、じわじわいいことが。気長にまとう',
      'Good things are coming, little by little. Be patient.',
      'Хорошее придёт постепенно. Наберитесь терпения.',
    ),
    t(
      'きょうのたねが、あした花をさかせるよ',
      'Today’s seeds will bloom tomorrow.',
      'Сегодняшние семена расцветут завтра.',
    ),
    t(
      '深呼吸をひとつ。それだけで、ちょっと元気に',
      'Take one deep breath. That alone lifts you a little.',
      'Сделайте один глубокий вдох — уже станет чуть легче.',
    ),
    t(
      'やさしい言葉が、ぐるっと回って返ってくる',
      'Kind words come back around to you.',
      'Добрые слова возвращаются к вам.',
    ),
  ],
  kyo: [
    t(
      '今日は足もとに気をつけて、のんびりと',
      'Watch your step today, and take it slow.',
      'Сегодня смотрите под ноги и не торопитесь.',
    ),
    t(
      'むりをしない日。おいしいものを食べて、早めにおやすみ',
      'A day to go easy. Eat something tasty and rest early.',
      'День без спешки. Поешьте вкусного и ложитесь пораньше.',
    ),
    t(
      '雨のあとには虹が出る。明日はきっといい日',
      'After the rain comes a rainbow. Tomorrow will be a good day.',
      'После дождя бывает радуга. Завтра будет хороший день.',
    ),
    t(
      'だれかに話すと、気持ちが軽くなるよ',
      'Talking with someone will lighten your heart.',
      'Поговорите с кем-нибудь — на душе станет легче.',
    ),
  ],
};

/** おみくじを引く（結果と、ひとことの番号）。 */
export function drawFortune(random: () => number = Math.random): {
  fortune: Fortune;
  message: number;
} {
  const total = fortunes.reduce((sum, fortune) => sum + fortuneOdds[fortune], 0);
  let roll = random() * total;
  let chosen: Fortune = fortunes[fortunes.length - 1]!;
  for (const fortune of fortunes) {
    roll -= fortuneOdds[fortune];
    if (roll < 0) {
      chosen = fortune;
      break;
    }
  }
  const message = Math.floor(random() * fortuneMessages[chosen].length);
  return { fortune: chosen, message };
}

export function isFortune(value: string): value is Fortune {
  return (fortunes as readonly string[]).includes(value);
}

/** 今日のおみくじ（その日の1回目で決まる）。 */
export interface FortuneResult {
  fortune: Fortune;
  message: number;
  /** 日本時間の日付。 */
  day: string;
}
