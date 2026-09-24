import type { trolley } from '@family-tree/plaza';

/**
 * トロッコの2択クイズ（rnakaa/family-tree#9）。言葉・漢字・英語・常識を、言語ごとに。
 * 答えは画面に配るまでサーバーの中だけに置く（左右は出すたびにくじで決める）。
 * [分野, 問題, 正しい答え, まちがいの答え]
 */
type Row = [trolley.Category, string, string, string];

const ja: Row[] = [
  ['words', '「猫の手も借りたい」の意味は？', 'とても忙しい', '猫が大好き'],
  ['words', '「石橋をたたいて渡る」とは？', 'とても用心深い', '思いきりがいい'],
  ['words', '「のどから手が出る」とは？', 'とてもほしい', '声が出ない'],
  ['words', '「さばを読む」とは？', '数をごまかす', '魚をさばく'],
  ['words', '「目から鱗が落ちる」とは？', '急にわかるようになる', '悲しくて泣く'],
  ['words', '「猿も木から落ちる」とは？', '名人でも失敗する', 'サルは木登りが下手'],
  ['words', '「うり二つ」とは？', 'とてもよく似ている', 'ふたつに分ける'],
  ['kanji', '「海老」の読みは？', 'えび', 'かに'],
  ['kanji', '「向日葵」の読みは？', 'ひまわり', 'あさがお'],
  ['kanji', '「紫陽花」の読みは？', 'あじさい', 'すみれ'],
  ['kanji', '「蒲公英」の読みは？', 'たんぽぽ', 'れんげ'],
  ['kanji', '「土竜」の読みは？', 'もぐら', 'とかげ'],
  ['kanji', '「海月」の読みは？', 'くらげ', 'ひとで'],
  ['kanji', '「秋刀魚」の読みは？', 'さんま', 'まぐろ'],
  ['kanji', '「蝸牛」の読みは？', 'かたつむり', 'かぶとむし'],
  ['english', '「りんご」を英語で言うと？', 'Apple', 'Orange'],
  ['english', '「Thank you」の意味は？', 'ありがとう', 'ごめんなさい'],
  ['english', '「Library」はどこ？', '図書館', '病院'],
  ['english', '「Spring」はどの季節？', '春', '冬'],
  ['english', '「Grandmother」はだれ？', 'おばあさん', 'おじさん'],
  ['english', '「Rainbow」は何？', 'にじ', 'かみなり'],
  ['trivia', '富士山の高さは？', '3776メートル', '2776メートル'],
  ['trivia', '太陽がのぼるのはどの方角？', '東', '西'],
  ['trivia', 'クモの足は何本？', '8本', '6本'],
  ['trivia', '水が凍るのは何度？', '0度', '10度'],
  ['trivia', '日本でいちばん大きな湖は？', '琵琶湖', '霞ヶ浦'],
  ['trivia', 'パンダがよく食べるのは？', '竹', 'りんご'],
  ['trivia', '1時間は何分？', '60分', '100分'],
  ['trivia', '日本の首都は？', '東京', '大阪'],
  ['trivia', '青と黄色の絵の具を混ぜると何色？', '緑', '紫'],
];

const en: Row[] = [
  ['words', 'What does "break a leg" mean?', 'Good luck', 'Get hurt'],
  ['words', 'Which word means "very happy"?', 'Delighted', 'Gloomy'],
  ['words', 'What is the opposite of "ancient"?', 'Modern', 'Old'],
  ['words', 'What is the plural of "mouse"?', 'Mice', 'Mouses'],
  ['words', 'What is the plural of "child"?', 'Children', 'Childs'],
  ['words', 'What is the past tense of "go"?', 'Went', 'Goed'],
  ['words', 'Which spelling is correct?', 'Necessary', 'Neccessary'],
  ['words', 'Which word means the same as "big"?', 'Large', 'Tiny'],
  ['words', 'A baby cat is called a…', 'Kitten', 'Puppy'],
  ['english', 'What does the Japanese word "arigato" mean?', 'Thank you', 'Goodbye'],
  ['english', 'What does the Russian word "spasibo" mean?', 'Thank you', 'Hello'],
  ['english', 'Which of these is a fruit?', 'Tomato', 'Carrot'],
  ['trivia', 'How many days are in a week?', '7', '5'],
  ['trivia', 'Which planet is called the Red Planet?', 'Mars', 'Venus'],
  ['trivia', 'At what temperature does water freeze?', '0°C', '10°C'],
  ['trivia', 'How many legs does a spider have?', '8', '6'],
  ['trivia', 'Where does the sun rise?', 'In the east', 'In the west'],
  ['trivia', 'Which is the largest ocean?', 'The Pacific', 'The Atlantic'],
  ['trivia', 'Which of these is a mammal?', 'Dolphin', 'Shark'],
  ['trivia', 'What is the capital of Japan?', 'Tokyo', 'Kyoto'],
  ['trivia', 'What do bees make?', 'Honey', 'Milk'],
  ['trivia', 'How many minutes are in an hour?', '60', '100'],
  ['trivia', 'Which is the tallest animal?', 'Giraffe', 'Elephant'],
  ['trivia', 'Mixing blue and yellow paint makes…', 'Green', 'Purple'],
  ['trivia', 'How many months are in a year?', '12', '10'],
];

const ru: Row[] = [
  ['words', 'Что значит «бить баклуши»?', 'Бездельничать', 'Много работать'],
  ['words', 'Что значит «вешать нос»?', 'Грустить', 'Радоваться'],
  ['words', 'Закончите пословицу: «Без труда не вытащишь и…»', 'рыбку из пруда', 'кошку из дома'],
  ['words', 'Антоним слова «горячий»?', 'Холодный', 'Тёплый'],
  ['words', 'Как пишется правильно?', 'Корова', 'Карова'],
  ['words', 'Как правильно: «жи-ши» пишем с буквой…', 'И', 'Ы'],
  ['words', 'Множественное число слова «ребёнок»?', 'Дети', 'Ребёнки'],
  ['words', 'Сколько букв в русском алфавите?', '33', '32'],
  ['english', 'Как по-английски «яблоко»?', 'Apple', 'Orange'],
  ['english', 'Как по-английски «собака»?', 'Dog', 'Cat'],
  ['english', 'Что значит английское «Thank you»?', 'Спасибо', 'Пожалуйста'],
  ['english', 'Что значит японское «аригато»?', 'Спасибо', 'До свидания'],
  ['trivia', 'Сколько дней в неделе?', '7', '5'],
  ['trivia', 'Столица России?', 'Москва', 'Санкт-Петербург'],
  ['trivia', 'При какой температуре замерзает вода?', '0 °C', '10 °C'],
  ['trivia', 'Сколько ног у паука?', '8', '6'],
  ['trivia', 'Где встаёт солнце?', 'На востоке', 'На западе'],
  ['trivia', 'Какую планету называют Красной?', 'Марс', 'Венеру'],
  ['trivia', 'Сколько минут в часе?', '60', '100'],
  ['trivia', 'Самый большой океан?', 'Тихий', 'Атлантический'],
  ['trivia', 'Что делают пчёлы?', 'Мёд', 'Молоко'],
  ['trivia', 'Кто из них млекопитающее?', 'Дельфин', 'Акула'],
  ['trivia', 'Столица Японии?', 'Токио', 'Киото'],
  ['trivia', 'Смешаем синюю и жёлтую краску. Какой цвет?', 'Зелёный', 'Фиолетовый'],
  ['trivia', 'Сколько месяцев в году?', '12', '10'],
];

const banks: Record<string, Row[]> = { ja, en, ru };

export function questionBank(locale: string): trolley.TrolleyQuestion[] {
  return (banks[locale] ?? ja).map(([category, text, correct, wrong]) => ({
    category,
    text,
    correct,
    wrong,
  }));
}

/** 5問を選ぶ。同じ回に同じ問題は出さず、分野もなるべくばらけさせる。 */
export function pickQuestions(
  locale: string,
  count: number,
  random: () => number,
): trolley.TrolleyQuestion[] {
  const pool = questionBank(locale);
  // くじで並べ替えてから、分野が続かないように1問ずつ拾う。
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const picked: trolley.TrolleyQuestion[] = [];
  while (picked.length < count && pool.length > 0) {
    const last = picked.at(-1)?.category;
    const index = pool.findIndex((question) => question.category !== last);
    picked.push(pool.splice(index >= 0 ? index : 0, 1)[0]!);
  }
  return picked;
}
