const frequency =
  /^(?:時々|ときどき|たまに|いつも|常に|よく|しばしば|頻繁に|まれに|めったに|たいてい|ふつうは|普段は)/;

// Small hints for common categories where short glosses rarely share characters.
const themes = [
  frequency,
  /^(?:以前|以後|今|昔|最初|最後|最終的|最近|当時|その後|やがて|すぐに|まもなく|しばらく|これから|この前|突然)/,
  /(?:者|家|員|師|士|人|手|官|長)$/,
  /(?:費|賃|代金|料金|税|給料|収入|価格|値段|金額|通貨|予算)/,
  /(?:病|症|診|治療|医療|薬|痛|手術|感染|注射|患者)/,
  /(?:親|父|母|兄|弟|姉|妹|祖父|祖母|息子|娘|夫婦|いとこ)$/,
  /^(?:動物|生物|哺乳動物|魚|鳥|昆虫|猫|犬|鯨|牛|羊|馬|豚|猿|熊|象|虎|鹿|ネコ|イヌ|ウサギ|ライオン|イルカ)$/,
  /(?:天気|気候|気温|降水|湿度|天候|台風|雷|雪|雨|晴れ|曇り|嵐)/,
];

// Older imports have no partOfSpeech. Use the first gloss as a soft hint.
function wordClass(item, gloss) {
  const pos = item.partOfSpeech?.match(
    /形容動詞|形容詞|副詞|動詞|名詞|前置詞|接続詞/,
  );
  if (pos) return pos[0] === "形容動詞" ? "形容詞" : pos[0];
  if (/[?!？！。]$/.test(gloss)) return "会話";
  if (frequency.test(gloss) || (/[にく]$/.test(gloss) && /ly\b/i.test(item.en)))
    return "副詞";
  if (/(?:な|の|い|のある|ている|である)$/.test(gloss)) return "形容詞";
  if (/[うくぐすつぬぶむる]$/.test(gloss)) return "動詞";
  if (/[にでへと]$/.test(gloss)) return "副詞";
  return "名詞";
}

function bigrams(text) {
  const pairs = new Set();
  for (let i = 1; i < text.length; i++) pairs.add(text.slice(i - 1, i + 1));
  return pairs;
}

function overlap(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const key of a) if (b.has(key)) shared++;
  return (2 * shared) / (a.size + b.size);
}

function ratio(a, b) {
  return Math.min(a, b) / Math.max(a, b, 1);
}

function profile(item, field) {
  const gloss = item.ja?.split(/[、,／/]/, 1)[0].trim() || "";
  const words = item.en?.toLowerCase().match(/[a-z0-9’']+/g) || [];
  const sentence = item.kind === "sentence";
  const text = item[field]
    .toLowerCase()
    .replace(/[.…〜~]/g, "")
    .trim();
  return {
    sentence,
    pos: !sentence && wordClass(item, gloss),
    theme: sentence ? -1 : themes.findIndex((pattern) => pattern.test(gloss)),
    frame: gloss.match(/^(?:…|〜|[.]{3})([をにとのがで])/u)?.[1],
    words,
    tokens: sentence && new Set(words),
    length: text.length,
    question: /[?？]/.test(text),
    katakana: /^[ァ-ヴー・]+$/.test(gloss),
    kanji: new Set(item.ja?.match(/\p{Script=Han}/gu)),
    pairs: bigrams(text),
    section: item.section,
    sentenceNumber: item.sentenceNumber,
  };
}

// Rank the visible answers. Ties and close scores vary between attempts.
export function choiceRanker(item, field) {
  const a = profile(item, field);
  return (candidate) => {
    const b = profile(candidate, field);
    const sameTopic = a.section != null && a.section === b.section;
    let score = sameTopic ? 12 : 0;
    score += 20 * ratio(a.length, b.length);
    score += 24 * overlap(a.kanji, b.kanji);
    score += (field === "en" ? 42 : 18) * overlap(a.pairs, b.pairs);
    if (a.sentence) {
      if (a.question === b.question) score += 15;
      score += 18 * overlap(a.tokens, b.tokens);
    } else {
      if (a.pos === b.pos) score += 32;
      if (a.words.length > 1 && b.words.length > 1 && a.words[0] === b.words[0])
        score += 10;
      if (a.theme >= 0 && a.theme === b.theme)
        score += field === "ja" ? 24 : 12;
      if (field === "ja") {
        if (a.katakana === b.katakana) score += 8;
        if (a.frame === b.frame) score += 10;
      }
      if (a.sentenceNumber != null && a.sentenceNumber === b.sentenceNumber)
        score += 5;
      if (field === "en") {
        if ((a.words.length === 1) === (b.words.length === 1)) score += 14;
        score += 15 * ratio(a.words.length, b.words.length);
        if (a.words.length > 1 && a.words.at(-1) === b.words.at(-1)) score += 8;
      }
    }
    return score;
  };
}
