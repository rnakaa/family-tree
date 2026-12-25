import type { Locale } from '@family-tree/shared';

/** 3つの言語の文。画面が送ってくる言語（x-locale）に合わせて、どれか1つを返す。 */
export type LocalizedText = Readonly<Record<Locale, string>>;

/**
 * 画面に出るエラーの文（rnakaa/family-tree#16）。
 * 日本語だけで返すと、英語やロシア語の画面にも日本語が出てしまうので、ここに3つの言語で置く。
 * 役割の名前は画面の翻訳（apps/web/messages の role_*）にそろえる。
 */
export const errorText = {
  unauthorized: {
    ja: 'ログインが必要です',
    en: 'Please sign in to continue.',
    ru: 'Войдите, чтобы продолжить.',
  },
  forbidden: {
    ja: 'この操作の権限がありません',
    en: "You don't have permission to do this.",
    ru: 'У вас нет прав на это действие.',
  },
  notFound: { ja: '見つかりません', en: 'Not found.', ru: 'Не найдено.' },
  conflict: {
    ja: '他の人が先に更新しました。読み込み直してください',
    en: 'Someone else updated this first. Please reload.',
    ru: 'Кто-то уже изменил эти данные. Обновите страницу.',
  },
  validation: {
    ja: '入力内容を確認してください',
    en: 'Please check what you entered.',
    ru: 'Проверьте введённые данные.',
  },
  internal: {
    ja: 'サーバー側で問題が起きました',
    en: 'Something went wrong on the server.',
    ru: 'На сервере произошла ошибка.',
  },
  signupDisabled: {
    ja: '登録は招待リンクからのみ行えます',
    en: 'You can only join through an invitation link.',
    ru: 'Зарегистрироваться можно только по ссылке-приглашению.',
  },
  gedcomEmpty: {
    ja: 'GEDCOMの中身が空です',
    en: 'The GEDCOM file is empty.',
    ru: 'Файл GEDCOM пуст.',
  },
  gedcomInvalid: {
    ja: 'GEDCOMとして読めません（HEADが見つかりません）',
    en: "This doesn't look like a GEDCOM file (no HEAD record).",
    ru: 'Не удалось прочитать файл как GEDCOM (нет записи HEAD).',
  },
  ownerOnlyAddsOwner: {
    ja: 'オーナーを増やせるのはオーナーだけです',
    en: 'Only an owner can make someone else an owner.',
    ru: 'Назначать владельцев может только владелец.',
  },
  ownerProtected: {
    ja: 'オーナーのアカウントを変えられるのはオーナーだけです',
    en: "Only an owner can change an owner's account.",
    ru: 'Изменять учётную запись владельца может только владелец.',
  },
  tooManyTries: {
    ja: '続けて何度も試したため、しばらく待ってからお試しください',
    en: 'Too many tries. Please wait a while and try again.',
    ru: 'Слишком много попыток. Подождите немного и попробуйте снова.',
  },
  joinWrong: {
    ja: 'この合言葉では登録できません。家族から届いた言葉を、もう一度確かめてください',
    en: "This passphrase can't be used to join. Please check the words your family sent you.",
    ru: 'С этими секретными словами зарегистрироваться нельзя. Проверьте сообщение от родных.',
  },
  joinPassphraseShort: {
    ja: '合言葉が短すぎます。関係のない言葉を4つ以上つなげてください',
    en: 'The passphrase is too short. Please use four or more unrelated words.',
    ru: 'Слишком коротко. Возьмите четыре или больше не связанных между собой слова.',
  },
  joinPassphraseSimple: {
    ja: 'この合言葉は当てられやすそうです。くり返しや並び順をさけて、別の言葉にしてください',
    en: 'This passphrase is too easy to guess. Please avoid repeats and sequences.',
    ru: 'Эти слова легко угадать. Избегайте повторов и последовательностей.',
  },
  inviteEmailTaken: {
    ja: 'このメールアドレスは、もう登録されています。ログインしてください',
    en: 'This email address is already registered. Please sign in.',
    ru: 'Этот адрес уже зарегистрирован. Войдите в систему.',
  },
  ownRole: {
    ja: '自分の権限は変えられません',
    en: "You can't change your own role.",
    ru: 'Нельзя изменить собственную роль.',
  },
  resetLinkFailed: {
    ja: '再設定リンクを作れませんでした',
    en: "Couldn't create a password reset link.",
    ru: 'Не удалось создать ссылку для сброса пароля.',
  },
  historyNotFound: {
    ja: 'その履歴は見つかりません',
    en: 'That history entry was not found.',
    ru: 'Эта запись истории не найдена.',
  },
  alreadyReverted: {
    ja: 'この変更はすでに元に戻されています',
    en: 'This change has already been undone.',
    ru: 'Это изменение уже отменено.',
  },
  notRevertible: {
    ja: 'この種類の変更は元に戻せません',
    en: "This kind of change can't be undone.",
    ru: 'Такое изменение нельзя отменить.',
  },
  revertMissing: {
    ja: '元に戻すための記録がありません',
    en: "There's no record to undo this change with.",
    ru: 'Нет данных, чтобы отменить это изменение.',
  },
  unionNotFound: {
    ja: 'その夫婦の記録は見つかりません',
    en: "That couple's record was not found.",
    ru: 'Запись об этой паре не найдена.',
  },
  personCreateFailed: {
    ja: '人物を作成できませんでした',
    en: "Couldn't add the person.",
    ru: 'Не удалось добавить человека.',
  },
  unionCreateFailed: {
    ja: '夫婦の関係を作成できませんでした',
    en: "Couldn't create the couple.",
    ru: 'Не удалось создать пару.',
  },
  lineageCycle: {
    ja: 'その人を子にすると家系が循環してしまいます',
    en: 'Making them a child would create a loop in the family tree.',
    ru: 'Если сделать этого человека ребёнком, в древе появится замкнутый круг.',
  },
  personNotFound: {
    ja: 'その人物は見つかりません',
    en: 'That person was not found.',
    ru: 'Этот человек не найден.',
  },
  personTaken: {
    ja: 'この方は、もうほかのアカウントとつながっています。違うときは、オーナーに知らせてください',
    en: 'This person is already linked to another account. If that’s wrong, please tell the owner.',
    ru: 'Этот человек уже связан с другой учётной записью. Если это ошибка, сообщите владельцу.',
  },
  personNotLiving: {
    ja: '亡くなった方は、アカウントとつなげません',
    en: 'You can’t link an account to someone who has passed away.',
    ru: 'Нельзя связать учётную запись с умершим человеком.',
  },
  alreadyCouple: {
    ja: 'この2人は、もう夫婦としてつながっています',
    en: 'These two are already recorded as a couple.',
    ru: 'Эти двое уже записаны как пара.',
  },
  alreadyParent: {
    ja: 'この2人は、もう親子としてつながっています。つなぎ直さなくて大丈夫です',
    en: 'These two are already connected as parent and child. There’s no need to connect them again.',
    ru: 'Эти двое уже связаны как родитель и ребёнок. Связывать их ещё раз не нужно.',
  },
  alreadySibling: {
    ja: 'この2人は、もうきょうだいとしてつながっています。つなぎ直さなくて大丈夫です',
    en: 'These two are already connected as siblings. There’s no need to connect them again.',
    ru: 'Эти двое уже связаны как братья и сёстры. Связывать их ещё раз не нужно.',
  },
  samePerson: {
    ja: '同じ人物同士はつなげません',
    en: "You can't connect a person to themselves.",
    ru: 'Нельзя связать человека с самим собой.',
  },
  parentLinkNotFound: {
    ja: 'その親子関係は登録されていません',
    en: "That parent–child link isn't recorded.",
    ru: 'Такая связь «родитель — ребёнок» не записана.',
  },
  editorInvitesUpToEditor: {
    ja: '編集者が招待できるのは、編集者と閲覧者だけです',
    en: 'Editors can only invite editors and viewers.',
    ru: 'Редакторы могут приглашать только редакторов и читателей.',
  },
  inviteInvalid: {
    ja: 'この招待リンクは使えません。もう一度送ってもらってください',
    en: "This invitation link can't be used. Please ask for a new one.",
    ru: 'Эта ссылка-приглашение недействительна. Попросите прислать новую.',
  },
  inviteEmailMismatch: {
    ja: '招待されたメールアドレスと違います',
    en: "This isn't the email address that was invited.",
    ru: 'Это не тот адрес, на который пришло приглашение.',
  },
  kinshipNoSelf: {
    ja: '自分が家系図のどこにいるか分からないため、続柄を計算できません',
    en: "We can't work out the relationship because your place in the tree isn't set.",
    ru: 'Невозможно определить родство: ваше место в древе не указано.',
  },
  questionNotFound: {
    ja: 'その質問は見つかりません',
    en: 'That question was not found.',
    ru: 'Вопрос не найден.',
  },
  decorDate: {
    ja: 'date は YYYY-MM-DD の形で指定してください',
    en: 'Give the date as YYYY-MM-DD.',
    ru: 'Укажите date в формате ГГГГ-ММ-ДД.',
  },
  giftNotFound: {
    ja: 'プレゼントが見つかりません',
    en: 'That gift was not found.',
    ru: 'Подарок не найден.',
  },
  itemsShort: {
    ja: 'その品物が足りません',
    en: 'You don’t have enough of that item.',
    ru: 'Этого предмета не хватает.',
  },
  itemNotOwned: {
    ja: 'その品物を持っていません',
    en: 'You don’t own that item.',
    ru: 'У вас нет этого предмета.',
  },
  loadoutItem: {
    ja: 'その品物は、そこには使えません',
    en: 'That item can’t go in that slot.',
    ru: 'Этот предмет нельзя поставить сюда.',
  },
  giftRecipientHas: {
    ja: '相手はもうその品を持っています（まだ開けていない贈り物の中にもあります）',
    en: 'They already have that item (or it’s waiting in an unopened gift).',
    ru: 'У получателя уже есть этот предмет (или он ждёт в подарке).',
  },
  giftBoughtLimit: {
    ja: 'お店で買って贈れるのは、1日10回までです',
    en: 'You can send up to 10 shop gifts a day.',
    ru: 'Можно дарить до 10 покупок в день.',
  },
  badgesTooMany: {
    ja: '名札に飾れる実績は3つまでです',
    en: 'You can show up to 3 achievements on your name tag.',
    ru: 'На бейдже можно показать не больше 3 достижений.',
  },
  badgeLocked: {
    ja: 'まだとっていない実績は飾れません',
    en: 'You can only show achievements you’ve earned.',
    ru: 'Показывать можно только полученные достижения.',
  },
  titleLocked: {
    ja: 'その称号は、まだ使えません',
    en: 'That title isn’t available to you yet.',
    ru: 'Это звание пока вам недоступно.',
  },
  notSpecial: {
    ja: 'その品は使えません',
    en: 'That item can’t be used.',
    ru: 'Этот предмет нельзя использовать.',
  },
  effectVariant: {
    ja: '景色やお天気を選んでください',
    en: 'Please choose a scenery or weather.',
    ru: 'Выберите пейзаж или погоду.',
  },
  effectNotFound: {
    ja: 'その効き目は見つかりません（もう終わったかもしれません）',
    en: 'That effect wasn’t found (it may have already ended).',
    ru: 'Эффект не найден (возможно, он уже закончился).',
  },
  tournamentActive: {
    ja: 'もう貼り出しているトーナメントがあります（1人1つまで）',
    en: 'You already have a tournament on the board (one at a time).',
    ru: 'У вас уже есть турнир на доске (не больше одного).',
  },
  tournamentCandidates: {
    ja: '開く日時の候補を、これから先の日時で1〜3個選んでください',
    en: 'Choose one to three future dates and times for the tournament.',
    ru: 'Выберите от одной до трёх будущих дат и времени для турнира.',
  },
  tournamentClosed: {
    ja: 'このトーナメントは、もう参加を受け付けていません',
    en: 'This tournament is no longer taking entries.',
    ru: 'В этот турнир больше не принимают участников.',
  },
  tournamentOrganizer: {
    ja: '貼り出した人は、参加をやめられません（取り消すことはできます）',
    en: 'The organizer can’t leave (but can cancel the tournament).',
    ru: 'Организатор не может выйти (но может отменить турнир).',
  },
  tournamentCancel: {
    ja: '取り消せるのは、募集中なら貼り出した人、始まってからはオーナーだけです',
    en: 'Only the organizer (while recruiting) or the owner can cancel this.',
    ru: 'Отменить может только организатор (пока идёт набор) или владелец.',
  },
  tournamentReschedule: {
    ja: '日時を変えられるのは、始まる前のトーナメントで、これから先の日時だけです',
    en: 'You can only move a tournament that hasn’t started, to a future time.',
    ru: 'Перенести можно только ещё не начавшийся турнир и только на будущее время.',
  },
  petNotOwned: {
    ja: 'そのペットは持っていません',
    en: 'You don’t have that pet.',
    ru: 'У вас нет такого питомца.',
  },
  bedNotFound: {
    ja: 'その花壇は見つかりません',
    en: 'That flower bed doesn’t exist.',
    ru: 'Такой клумбы нет.',
  },
  bedEmpty: {
    ja: 'まだ何も植えていないので、水はやれません。先に種をまいてください',
    en: 'Nothing is planted yet, so there is nothing to water. Plant a seed first.',
    ru: 'Здесь ещё ничего не посажено. Сначала посадите семена.',
  },
  alreadyWatered: {
    ja: 'この花壇には、今日はもう水をやりました。また明日どうぞ',
    en: 'You already watered this bed today. Come back tomorrow.',
    ru: 'Сегодня вы уже поливали эту клумбу. Приходите завтра.',
  },
  bedTaken: {
    ja: 'この花壇には花が植わっています。植えかえられるのは、花壇の持ち主と植えた人だけです',
    en: 'Something is already growing here. Only the bed’s owner or the person who planted it can replant.',
    ru: 'Здесь уже что-то растёт. Пересадить может только хозяин клумбы или тот, кто сажал.',
  },
  notBlooming: {
    ja: 'いま咲いている花だけ摘めます',
    en: 'You can only cut flowers that are in bloom.',
    ru: 'Срезать можно только распустившиеся цветы.',
  },
  cutNotAllowed: {
    ja: '花を摘めるのは、花壇の持ち主と植えた人だけです',
    en: 'Only the bed’s owner or the person who planted it can cut the flowers.',
    ru: 'Срезать цветы может только хозяин клумбы или тот, кто сажал.',
  },
  crossMismatch: {
    ja: 'かけ合わせられるのは、いま咲いている、同じ花の色ちがいどうしです',
    en: 'You can only cross two blooming beds of the same flower in different colours.',
    ru: 'Скрестить можно только две цветущие клумбы с одним цветком разных окрасок.',
  },
  crossedToday: {
    ja: 'かけ合わせは1日1回です。また明日どうぞ',
    en: 'You can cross flowers once a day. Come back tomorrow.',
    ru: 'Скрещивать цветы можно раз в день. Приходите завтра.',
  },
  noHybridSeed: {
    ja: 'その花の、かけ合わせた種は持っていません',
    en: 'You don’t have a crossed seed of that flower.',
    ru: 'У вас нет гибридного семени этого цветка.',
  },
  bouquetSize: {
    ja: '花束は、3本から7本でつくれます',
    en: 'A bouquet needs 3 to 7 flowers.',
    ru: 'В букете должно быть от 3 до 7 цветов.',
  },
  bouquetStems: {
    ja: 'かごに、その花が足りません',
    en: 'You don’t have enough of those flowers in your basket.',
    ru: 'В корзине не хватает этих цветов.',
  },
  bouquetSelf: {
    ja: '花束は、ほかの家族の花壇に贈れます',
    en: 'Bouquets are for other family members’ beds.',
    ru: 'Букет можно подарить только кому-то из родных.',
  },
  bouquetLimit: {
    ja: '花束を贈れるのは1日3つまでです。また明日どうぞ',
    en: 'You can give 3 bouquets a day. Come back tomorrow.',
    ru: 'В день можно подарить 3 букета. Приходите завтра.',
  },
  visitorGone: {
    ja: 'もう、どこかへ行ってしまいました',
    en: 'It has already gone somewhere else.',
    ru: 'Гость уже куда-то исчез.',
  },
  unknownFlower: {
    ja: 'その種はありません',
    en: 'There is no such seed.',
    ru: 'Таких семян нет.',
  },
  notOnSale: {
    ja: 'その品物は、いまお店で売っていません',
    en: 'That item isn’t for sale right now.',
    ru: 'Этот предмет сейчас не продаётся.',
  },
  alreadyOwned: {
    ja: 'その品物は、もう持っています',
    en: 'You already have that item.',
    ru: 'У вас уже есть этот предмет.',
  },
  purchaseLimit: {
    ja: 'その品物は、もう買える数まで買いました',
    en: 'You’ve bought as many of that item as you can.',
    ru: 'Вы уже купили максимум этого предмета.',
  },
  purchaseQuantity: {
    ja: '買う数がおかしいです',
    en: 'That quantity isn’t allowed.',
    ru: 'Недопустимое количество.',
  },
  coinsShort: {
    ja: 'コインが足りません',
    en: 'You don’t have enough coins.',
    ru: 'Недостаточно монет.',
  },
  coinAdjust: {
    ja: 'コインの増減は、-99,999〜99,999 のあいだの0でない数にしてください',
    en: 'Enter a non-zero amount between -99,999 and 99,999.',
    ru: 'Укажите ненулевое число от -99 999 до 99 999.',
  },
  itemAdjust: {
    ja: '足す・引く数と、表にある品を選んでください',
    en: 'Choose an item from the catalog and an amount to add or remove.',
    ru: 'Выберите предмет из каталога и количество.',
  },
  memberNotFound: {
    ja: 'そのメンバーは見つかりません',
    en: 'That member was not found.',
    ru: 'Участник не найден.',
  },
  giftSelf: {
    ja: '自分には贈れません',
    en: "You can't send a gift to yourself.",
    ru: 'Нельзя отправить подарок самому себе.',
  },
  giftItem: {
    ja: 'この品物は贈れません',
    en: "This item can't be given as a gift.",
    ru: 'Этот предмет нельзя подарить.',
  },
  giftRecipientNotFound: {
    ja: '贈る相手が見つかりません',
    en: "We couldn't find who you're sending this to.",
    ru: 'Получатель не найден.',
  },
  giftLimit: {
    ja: '今日はもうプレゼントを贈りました',
    en: "You've already sent today's gift.",
    ru: 'Вы уже отправили подарок сегодня.',
  },
  photoNotFound: {
    ja: 'その写真は見つかりません',
    en: 'That photo was not found.',
    ru: 'Фотография не найдена.',
  },
  photoSlotNotFound: {
    ja: 'その写真の枠が見つかりません',
    en: 'The photo upload slot was not found.',
    ru: 'Место для загрузки фото не найдено.',
  },
  photoNotLinked: {
    ja: 'その写真はこの人に登録されていません',
    en: "That photo isn't linked to this person.",
    ru: 'Эта фотография не привязана к этому человеку.',
  },
  imageEmpty: { ja: '画像が空です', en: 'The image is empty.', ru: 'Изображение пустое.' },
  imageTooLarge: {
    ja: '画像が大きすぎます',
    en: 'The image is too large.',
    ru: 'Изображение слишком большое.',
  },
  imageUnreadable: {
    ja: '画像として読めませんでした',
    en: "Couldn't read this as an image.",
    ru: 'Не удалось прочитать изображение.',
  },
} as const satisfies Record<string, LocalizedText>;

export type ErrorTextKey = keyof typeof errorText;
