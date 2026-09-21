import type { AnswerType, QuestionTarget } from '@family-tree/shared';

export interface SeedQuestion {
  category: string;
  ja: string;
  en: string;
  answerType?: AnswerType;
  target?: QuestionTarget;
  minAge?: number;
}

/**
 * 初期の質問リスト（要件 7章の64問）。
 * 質問はコードに埋め込まず、起動時にこの一覧をDBへ流し込む。
 * 管理者は追加・非表示にでき、追記した質問は上書きされない。
 */
export const seedQuestions: SeedQuestion[] = [
  { category: '食べ物', ja: '好きな食べ物は？', en: 'What is your favourite food?' },
  { category: '食べ物', ja: '嫌いな食べ物は？', en: 'What food do you dislike?' },
  { category: '食べ物', ja: '得意料理は？', en: 'What dish are you known for?' },
  {
    category: '食べ物',
    ja: '子どもの頃の家の味は？',
    en: 'What did home taste like when you were a child?',
    answerType: 'long',
  },
  { category: '食べ物', ja: '最後の晩餐に食べたいものは？', en: 'What would your last meal be?' },
  {
    category: '食べ物',
    ja: 'よく行く（行っていた）お店は？',
    en: 'Which restaurant do you go (or used to go) to?',
  },
  {
    category: '食べ物',
    ja: 'お酒は飲む？好きなお酒は？',
    en: 'Do you drink? What is your favourite?',
  },
  { category: '食べ物', ja: 'おやつの定番は？', en: 'What is your go-to snack?' },

  { category: '子ども時代', ja: '子どもの頃のあだ名は？', en: 'What were you called as a child?' },
  {
    category: '子ども時代',
    ja: '育った家はどんな家？',
    en: 'What was the house you grew up in like?',
    answerType: 'long',
  },
  { category: '子ども時代', ja: '子どもの頃の遊びは？', en: 'What games did you play as a child?' },
  {
    category: '子ども時代',
    ja: '将来の夢は何だった？',
    en: 'What did you want to be when you grew up?',
  },
  {
    category: '子ども時代',
    ja: '親に一番叱られたことは？',
    en: 'What did your parents scold you for most?',
    answerType: 'long',
  },
  {
    category: '子ども時代',
    ja: '一番古い記憶は？',
    en: 'What is your earliest memory?',
    answerType: 'long',
  },
  {
    category: '子ども時代',
    ja: '好きだった教科と嫌いだった教科は？',
    en: 'Which school subjects did you love and hate?',
  },
  {
    category: '子ども時代',
    ja: '学生時代の部活動は？',
    en: 'What clubs or sports were you in at school?',
  },

  { category: '仕事と学び', ja: '初めての仕事は？', en: 'What was your first job?', minAge: 15 },
  {
    category: '仕事と学び',
    ja: '仕事で一番誇らしいことは？',
    en: 'What work are you proudest of?',
    answerType: 'long',
    minAge: 15,
  },
  {
    category: '仕事と学び',
    ja: '今の仕事を選んだ理由は？',
    en: 'Why did you choose your line of work?',
    answerType: 'long',
    minAge: 15,
  },
  {
    category: '仕事と学び',
    ja: '初任給で何を買った？',
    en: 'What did you buy with your first pay?',
    minAge: 15,
  },
  {
    category: '仕事と学び',
    ja: '人生で一番影響を受けた先生・上司は？',
    en: 'Which teacher or boss shaped you most?',
    answerType: 'long',
  },
  {
    category: '仕事と学び',
    ja: '今から学びたいことは？',
    en: 'What would you still like to learn?',
  },

  {
    category: '恋愛と結婚',
    ja: '配偶者との出会いは？',
    en: 'How did you meet your spouse?',
    answerType: 'long',
    minAge: 15,
  },
  {
    category: '恋愛と結婚',
    ja: 'プロポーズの言葉は？',
    en: 'What were the words of the proposal?',
    minAge: 15,
  },
  {
    category: '恋愛と結婚',
    ja: '最初のデートはどこ？',
    en: 'Where was your first date?',
    minAge: 15,
  },
  {
    category: '恋愛と結婚',
    ja: '結婚式の思い出は？',
    en: 'What do you remember about your wedding?',
    answerType: 'long',
    minAge: 15,
  },
  {
    category: '恋愛と結婚',
    ja: '夫婦を長続きさせる秘訣は？',
    en: 'What keeps a marriage going?',
    answerType: 'long',
    minAge: 15,
  },
  {
    category: '恋愛と結婚',
    ja: '新婚の頃に住んでいた場所は？',
    en: 'Where did you live as newlyweds?',
    minAge: 15,
  },

  {
    category: '家族',
    ja: '子どもが生まれた日のことは？',
    en: 'What do you remember about the day your child was born?',
    answerType: 'long',
    minAge: 15,
  },
  {
    category: '家族',
    ja: '名前の由来は？',
    en: 'Where does your name come from?',
    answerType: 'long',
  },
  {
    category: '家族',
    ja: '親から言われて残っている言葉は？',
    en: 'What did a parent say that stayed with you?',
    answerType: 'long',
  },
  {
    category: '家族',
    ja: '家族で行った一番の旅行は？',
    en: 'What was the best family trip?',
    answerType: 'long',
  },
  {
    category: '家族',
    ja: '家族の中で自分に似ている人は？',
    en: 'Who in the family are you most like?',
  },
  {
    category: '家族',
    ja: '家族の恐ろしい（面白い）話は？',
    en: 'What is the family story worth retelling?',
    answerType: 'long',
  },
  {
    category: '家族',
    ja: '正月やお盆の過ごし方は？',
    en: 'How does your family spend the holidays?',
    answerType: 'long',
  },
  {
    category: '家族',
    ja: '子や孫に伝えたいことは？',
    en: 'What do you want your children and grandchildren to know?',
    answerType: 'long',
  },

  { category: '好きなもの', ja: '好きな音楽・歌手は？', en: 'What music or singer do you love?' },
  { category: '好きなもの', ja: 'カラオケの十八番は？', en: 'What is your karaoke song?' },
  {
    category: '好きなもの',
    ja: '人生で一番好きな映画・本は？',
    en: 'What is your favourite film or book?',
  },
  { category: '好きなもの', ja: '好きな季節は？', en: 'Which season do you like best?' },
  { category: '好きなもの', ja: '好きな色は？', en: 'What is your favourite colour?' },
  { category: '好きなもの', ja: '好きな花は？', en: 'What is your favourite flower?' },
  {
    category: '好きなもの',
    ja: '応援しているチーム・選手は？',
    en: 'Which team or player do you support?',
  },
  {
    category: '好きなもの',
    ja: '飼っていたペットは？',
    en: 'What pets have you had?',
    answerType: 'photo',
  },

  {
    category: '人生',
    ja: '人生で一番嬉しかった日は？',
    en: 'What was the happiest day of your life?',
    answerType: 'long',
  },
  {
    category: '人生',
    ja: '一番大変だった時期と、どう乗り越えた？',
    en: 'What was your hardest time, and how did you get through it?',
    answerType: 'long',
  },
  { category: '人生', ja: '人生で一番の買い物は？', en: 'What is the best thing you ever bought?' },
  { category: '人生', ja: 'やり直せるなら何歳に戻る？', en: 'If you could go back, to what age?' },
  { category: '人生', ja: '自分を一言で表すと？', en: 'Describe yourself in one word.' },
  { category: '人生', ja: '座右の銘は？', en: 'What words do you live by?' },
  { category: '人生', ja: '生まれ変わったら何になりたい？', en: 'What would you come back as?' },
  {
    category: '人生',
    ja: '20歳の自分に言いたいことは？',
    en: 'What would you tell your twenty-year-old self?',
    answerType: 'long',
  },

  {
    category: '時代と場所',
    ja: '生まれた町はどんな場所だった？',
    en: 'What was your home town like?',
    answerType: 'long',
  },
  {
    category: '時代と場所',
    ja: '当時の物の値段で覚えているものは？',
    en: 'What price from back then do you still remember?',
  },
  {
    category: '時代と場所',
    ja: '初めてテレビや携帯を持ったのは？',
    en: 'When did you get your first TV or mobile phone?',
  },
  {
    category: '時代と場所',
    ja: '印象に残っているニュースは？',
    en: 'Which news story stayed with you?',
    answerType: 'long',
  },
  {
    category: '時代と場所',
    ja: '一番長く住んだ町の好きな場所は？',
    en: 'In the town you lived longest, what was your favourite spot?',
  },
  {
    category: '時代と場所',
    ja: '今まで行った一番遠い場所は？',
    en: 'What is the furthest you have travelled?',
  },

  {
    category: '故人へ',
    ja: 'この人の口ぐせは？',
    en: 'What did they always say?',
    target: 'family',
  },
  {
    category: '故人へ',
    ja: 'この人との一番の思い出は？',
    en: 'What is your best memory of them?',
    answerType: 'long',
    target: 'family',
  },
  {
    category: '故人へ',
    ja: 'この人の得意料理の作り方は？',
    en: 'How did they make their signature dish?',
    answerType: 'long',
    target: 'family',
  },
  {
    category: '故人へ',
    ja: 'この人から教わったことは？',
    en: 'What did they teach you?',
    answerType: 'long',
    target: 'family',
  },
  {
    category: '故人へ',
    ja: 'この人らしいエピソードは？',
    en: 'What story captures who they were?',
    answerType: 'long',
    target: 'family',
  },
  {
    category: '故人へ',
    ja: '今会えたら伝えたいことは？',
    en: 'What would you tell them today?',
    answerType: 'long',
    target: 'family',
  },
];
