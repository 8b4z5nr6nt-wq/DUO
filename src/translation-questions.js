import { tenLimit, tenEdition } from "./translation-history.js";
import * as vocabulary from "./translation-vocabulary.js";
import { actions, descriptions, events, pairs } from "./translation-scenes.js";

// Edition 1 is deterministic and retained for replay in the journal. Every
// 12 days we use every situation once, changing the grammar on its next visit.
const speakers = [
  ["Mina", "ミナ"],
  ["Leo", "レオ"],
  ["Aya", "アヤ"],
  ["Ken", "ケン"],
  ["Emma", "エマ"],
  ["Riku", "リク"],
  ["Sam", "サム"],
  ["Yui", "ユイ"],
];
const teams = [
  ["we", "私たち"],
  ["they", "彼ら"],
  ["the team members", "チームのメンバーたち"],
  ["the volunteers", "ボランティアたち"],
  ["the staff[471:職員] members", "スタッフたち"],
];
const mod = (x, n) => ((x % n) + n) % n;

function shuffle(list, seed) {
  const result = [...list];
  let x = seed | 0;
  for (let i = result.length - 1; i > 0; i--) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((x / 4294967296) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
const inflect = (text, form) =>
  text.replace(/^[a-z]+/, (verb) => {
    const stem =
      verb === "submit" ? "submitt" : verb === "skip" ? "skipp" : verb;
    if (form === "ing") return stem.replace(/e$/, "") + "ing";
    if (verb === "build") return "built";
    if (verb === "leave") return "left";
    if (verb === "take") return "took";
    return stem + (stem.endsWith("e") ? "d" : "ed");
  });
const statement = (id, grammar, hint, english, ...choices) => ({
  id,
  grammar,
  hint,
  english,
  choices,
});

// The first translation in each frame is the key. The others change a
// specific feature such as agency, tense, polarity or the lexical meaning.
function intention([v, a, b = a], [name, n], index) {
  const ing = inflect(v, "ing"),
    pp = inflect(v, "past");
  const make = (id, g, h, en, ja, ...wrong) =>
    statement(
      id,
      g,
      h,
      name + " " + en,
      ...[ja, ja.replace(a, b), ...wrong].map((t) => n + "は" + t),
    );
  return [
    () =>
      make(
        1328,
        "intend to do",
        "これから行うつもりだという意図を表します。",
        `intends to ${v}`,
        a + "するつもりだ",
        a + "するつもりはない",
        a + "したつもりだ",
      ),
    () =>
      make(
        2440,
        "should have done",
        "過去にすべきだったのに、実際にはしなかったことを表します。",
        `should have ${pp}`,
        a + "すべきだった",
        a + "すべきではなかった",
        a + "したに違いない",
      ),
    () =>
      make(
        1980,
        "be reluctant to do",
        "気が進まないという意味で、できないわけではありません。",
        `is reluctant to ${v}`,
        a + "するのに気が進まない",
        a + "する気満々だ",
        a + "する許可を得ていない",
      ),
    () =>
      make(
        2443,
        "regret having done",
        "後悔しているのは、すでにしたことです。",
        `regrets having ${pp}`,
        a + "したことを後悔している",
        a + "しなかったことを後悔している",
        a + "するのをためらっている",
      ),
    () =>
      make(
        1334,
        "manage to do",
        "苦労しながらも動作を実現できたことを表します。",
        `managed to ${v}`,
        "何とか" + a + "することができた",
        a + "しようとしたが失敗した",
        a + "するよう指示した",
      ),
    () =>
      make(
        1855,
        "be about to do",
        "過去形の was と組み合わせて、動作の直前を表します。",
        `was about to ${v}`,
        a + "するところだった",
        a + "したばかりだった",
        a + "することに反対だった",
      ),
    () =>
      make(
        1823,
        "refuse to do",
        "申し出や依頼を断り、行動を拒む表現です。",
        `refused to ${v}`,
        a + "するのを断った",
        a + "するのを引き受けた",
        a + "するのを忘れた",
      ),
    () =>
      make(
        416,
        "fail to do",
        "しようとしたことが実現しなかったことを表します。",
        `failed to ${v}`,
        a + "することができなかった",
        a + "することができた",
        a + "する必要がなかった",
      ),
    () =>
      make(
        1909,
        "hesitate to do",
        "実行するか迷ったという意味です。結果までは述べていません。",
        `hesitated to ${v}`,
        a + "するのをためらった",
        a + "するのを急いだ",
        a + "したことを後悔した",
      ),
    () =>
      make(
        522,
        "decide not to do",
        "not は to 以下にかかり、しないという決定を表します。",
        `decided not to ${v}`,
        a + "しないと決めた",
        a + "すると決めた",
        a + "するかまだ決めていない",
      ),
    () =>
      make(
        1323,
        "be willing to do",
        "頼まれたら快く応じる気持ちを表します。",
        `is willing to ${v}`,
        a + "することに前向きだ",
        a + "することに消極的だ",
        a + "することを禁じられている",
      ),
    () =>
      make(
        2244,
        "insist on doing",
        "on の後ろは動名詞です。自分がそうすると言い張っています。",
        `insisted on ${ing}`,
        a + "すると言い張った",
        a + "したことを否定した",
        a + "するよう説得された",
      ),
  ][index]();
}

function interaction([v, a, b = a], [name, n], index) {
  const ing = inflect(v, "ing");
  const make = (id, g, h, en, ja, ...wrong) =>
    statement(id, g, h, en, ja, ja.replace(a, b), ...wrong);
  return [
    () =>
      make(
        1503,
        "persuade A to do",
        "説得を受け、実際に行動したのは A です。",
        `${name} persuaded me to ${v}`,
        n + "に説得されて私が" + a + "した",
        "私に説得されて" + n + "が" + a + "した",
        n + "に説得されて私は" + a + "するのをやめた",
      ),
    () =>
      make(
        1491,
        "advise A not to do",
        "助言を受ける人と、not が否定する動作を確認しましょう。",
        `I advised ${name} not to ${v}`,
        "私は" + n + "に" + a + "しないよう助言した",
        n + "は私に" + a + "しないよう助言した",
        "私は" + n + "に" + a + "するよう助言した",
      ),
    () =>
      make(
        1531,
        "encourage A to do",
        "A が行うように励ましたり、勧めたりする表現です。",
        `${name} encouraged us to ${v}`,
        n + "は私たちに" + a + "するよう勧めた",
        "私たちは" + n + "に" + a + "するよう勧めた",
        n + "は私たちに" + a + "しないよう勧めた",
      ),
    () =>
      make(
        1519,
        "prevent A from doing",
        "from 以下の動作を A ができないようにする表現です。",
        `A sudden emergency[997:緊急事態] prevented ${name} from ${ing}`,
        "突然の緊急事態で" + n + "は" + a + "できなかった",
        "突然の緊急事態で" + n + "は" + a + "するよう急かされた",
        n + "が" + a + "したおかげで緊急事態を防げた",
      ),
    () =>
      make(
        413,
        "expect A to do",
        "期待や予想を表し、実際に行ったかどうかは別です。",
        `We expected ${name} to ${v}`,
        "私たちは" + n + "が" + a + "すると予想していた",
        n + "は私たちが" + a + "すると予想していた",
        "私たちは" + n + "が" + a + "したと確認した",
      ),
    () =>
      make(
        1801,
        "force A to do",
        "受け身の was forced to は、せざるを得なかったという意味です。",
        `${name} was forced to ${v} at short notice[1235:事前の知らせ]`,
        n + "は急に" + a + "せざるを得なくなった",
        n + "は急に" + a + "する必要がなくなった",
        n + "は急にほかの人に" + a + "させた",
      ),
    () =>
      make(
        183,
        "be allowed to do",
        "受け身で許可を得ることを表します。義務とは区別しましょう。",
        `Only ${name} was allowed to ${v}`,
        n + "だけが" + a + "することを許された",
        n + "だけが" + a + "することを禁じられた",
        n + "だけが" + a + "するよう命じられた",
      ),
    () =>
      make(
        1955,
        "suggest that A do",
        "提案の内容を表す節では、主語が三人称単数でも原形を使えます。",
        `I suggested that ${name} ${v}`,
        "私は" + n + "が" + a + "してはどうかと提案した",
        n + "は私が" + a + "してはどうかと提案した",
        "私は" + n + "が" + a + "したと報告した",
      ),
    () =>
      make(
        2470,
        "If I were you, I’d …",
        "相手の立場を想定して伝える助言です。",
        `“If I were you, I’d ${v},” said ${name}`,
        n + "は「私があなたなら" + a + "する」と言った",
        n + "は「私があなたなら" + a + "しない」と言った",
        n + "は「私があなたに代わって" + a + "した」と言った",
      ),
    () =>
      make(
        1967,
        "have no choice but to do",
        "ほかに選択肢がないので、そうするしかないという意味です。",
        `${name} and I had no choice but to ${v}`,
        n + "と私は" + a + "するしかなかった",
        n + "と私は" + a + "する必要がなかった",
        n + "と私は" + a + "することができなかった",
      ),
    () =>
      make(
        1434,
        "had better not do",
        "強めの助言です。had があっても過去の話とは限りません。",
        `“You’d better not ${v},” said ${name}`,
        n + "は「" + a + "しないほうがいい」と言った",
        n + "は「" + a + "したほうがいい」と言った",
        n + "は「" + a + "すべきではなかった」と言った",
      ),
    () =>
      make(
        840,
        "It was A that …",
        "It was と that に挟まれた人を強調しています。",
        `It was ${name} that asked us to ${v}`,
        "私たちに" + a + "するよう頼んだのは" + n + "だった",
        "私たちが" + a + "するよう頼んだ相手は" + n + "だった",
        "私たちに" + a + "しないよう頼んだのは" + n + "だった",
      ),
  ][index]();
}

function description([noun, adj, topic, a, b = a], [name, n], index) {
  // Personal reports vary the viewpoint without changing the target inference.
  const make = (id, g, h, en, ja, ...wrong) =>
    statement(
      id,
      g,
      h,
      index % 2
        ? `According_to[2076:〜によると] ${name}, ${en.replace(/^The /, "the ")}`
        : `${name} says ${en.replace(/^The /, "the ")}`,
      ...[ja, ja.replace(a, b), ...wrong].map(
        (t) => `${n}によれば、${topic}は${t}`,
      ),
    );
  return [
    () =>
      make(
        1805,
        "far from",
        "後ろの性質を強く否定します。",
        noun + " is far from " + adj,
        a + "とは程遠い",
        a + "に違いない",
        a + "だとされている",
      ),
    () =>
      make(
        2554,
        "not necessarily",
        "部分否定で、そうでない場合もあるという意味です。",
        noun + " is not necessarily " + adj,
        "必ずしも" + a + "とは限らない",
        "決して" + a + "ではない",
        "間違いなく" + a + "だ",
      ),
    () =>
      make(
        2389,
        "seem to be",
        "見たところの印象で、断定を避けます。",
        noun + " seems to be " + adj,
        a + "だと思われる",
        a + "ではないようだ",
        a + "であるべきだ",
      ),
    () =>
      make(
        6,
        "turn out to be",
        "後から判明したことを表します。",
        noun + " turned out to be " + adj,
        a + "だと分かった",
        a + "だと予想されている",
        a + "ではないと分かった",
      ),
    () =>
      make(
        1970,
        "not … any longer",
        "以前そうだった状態が、今は終わったことを表します。",
        noun + " is not " + adj + " any longer",
        "もう" + a + "ではない",
        "まだ" + a + "だ",
        "以前からずっと" + a + "ではない",
      ),
    () =>
      make(
        1095,
        "be said to be",
        "人々の間にある評判や伝聞を表します。",
        noun + " is said to be " + adj,
        a + "だと言われている",
        a + "である必要はないと言われている",
        a + "ではないと言われている",
      ),
    () =>
      make(
        413,
        "be expected to be",
        "受け身で、そうなると予想されていることを表します。",
        noun + " is expected to be " + adj,
        a + "だと予想されている",
        a + "だと確認された",
        a + "ではないと予想されている",
      ),
    () =>
      make(
        1747,
        "not … at all",
        "at all は否定を強めます。",
        noun + " is not " + adj + " at all",
        "まったく" + a + "ではない",
        "必ずしも" + a + "とは限らない",
        "まったくもって" + a + "だ",
      ),
    () =>
      make(
        1178,
        "be likely to do",
        "実際にそうなる可能性が高いという判断です。",
        noun + " is likely to be " + adj,
        a + "である可能性が高い",
        a + "である可能性は低い",
        a + "ではないと判明した",
      ),
    () =>
      make(
        1632,
        "used to be",
        "以前の状態を表し、現在とは違うことを示唆します。",
        noun + " used to be " + adj,
        "以前は" + a + "だった",
        "以前は" + a + "ではなかった",
        "まもなく" + a + "になるだろう",
      ),
  ][index]();
}

const variant = (text, index) =>
  text.replace(/\{([^}]+)\}/g, (_, forms) => {
    const all = forms.split("/");
    return all[index] ?? all[1];
  });
function sequence([event, ja, v, b], [us, u], index) {
  const now = variant(event, 0),
    past = variant(event, 1),
    pp = variant(event, 2);
  const a = variant(ja, 0),
    done = variant(ja, 1),
    neg = variant(ja, 2);
  const result = u + "は" + b;
  const after = done + "直後に、" + result + "した",
    before = a + "前に、" + result + "した";
  const wait = neg + "限り、" + result + "しない";
  const make = statement;
  const pastV = inflect(v, "past");
  return [
    () =>
      make(
        1551,
        "as soon as",
        "時を表す節は、未来のことでも現在形になります。",
        `As soon as ${now}, ${us} will ${v}`,
        done + "らすぐに、" + result + "する",
        a + "前に、" + result + "する",
        done + "ら、" + result + "するのをやめる",
        after,
      ),
    () =>
      make(
        529,
        "No sooner had A … than B …",
        "倒置された前半が先に起こり、すぐ後に後半が起こります。",
        `No sooner had ${pp} than ${us} ${pastV}`,
        after,
        before,
        done + "かなり後に、" + result + "した",
        done + "のに、" + result + "しなかった",
      ),
    () =>
      make(
        2087,
        "unless",
        "条件を否定する接続詞です。主節の否定とは別に読み取ります。",
        `Unless ${now}, ${us} won't ${v}`,
        wait,
        done + "ら、" + result + "しない",
        neg + "限り、" + result + "する",
        done + "のに、" + result + "しなかった",
      ),
    () =>
      make(
        1218,
        "once",
        "ここでは回数ではなく、条件が満たされた後を表す接続詞です。",
        `Once ${now}, ${us} will ${v}`,
        done + "ら、" + result + "する",
        a + "前に、" + result + "する",
        done + "ら、" + result + "しない",
        done + "とき、" + result + "した",
      ),
    () =>
      make(
        840,
        "It was not until … that …",
        "その時点になって初めて行動した、という時の強調です。",
        `It was not until ${past} that ${us} ${pastV}`,
        done + "時点で初めて、" + result + "した",
        before,
        done + "時点でも、" + result + "しなかった",
        done + "ずっと後になって、" + result + "した",
      ),
    () =>
      make(
        738,
        "What if …?",
        "ある状況を仮定して、その場合の結果を尋ねます。",
        `What if ${us} ${pastV} right after ${past}?`,
        done + "直後に、" + result + "したらどうだろうか",
        a + "直前に、" + result + "したらどうだろうか",
        a + "前に" + result + "したのはなぜか",
        done + "後に" + result + "しなかったのはなぜか",
      ),
    () =>
      make(
        331,
        "every time",
        "繰り返す出来事のたびに行われる動作です。",
        `Every time ${past}, ${us} ${pastV}`,
        a + "たびに、" + result + "した",
        "最初に" + done + "ときだけ、" + result + "した",
        a + "たびに、" + result + "するのをやめた",
        a + "前に一度だけ、" + result + "した",
      ),
    () =>
      make(
        2292,
        "It won’t be long before …",
        "長くはかからない、つまり間もなく起こるという意味です。",
        `It won't be long before ${now}, and then ${us} will ${v}`,
        "まもなく" + a + "。その後で" + result + "する",
        a + "のはずっと先だ。その後で" + result + "する",
        "まもなく" + a + "。その前に" + result + "する",
        "まもなく" + a + "。その後も" + result + "しない",
      ),
  ][index]();
}

function contrast([a, b, x, y], [name, n], index) {
  const ingA = inflect(a, "ing"),
    ingB = inflect(b, "ing");
  const make = (id, g, h, en, ...ja) =>
    statement(id, g, h, name + " " + en, ...ja.map((t) => n + "は" + t));
  const rather = (p, q) => p + "よりもむしろ" + q + "ほうを選びたい";
  const both = (p, q) => p + "ことに加えて、" + q + "予定だ";
  const instead = (p, q) => p + "代わりに" + q + "つもりだ";
  return [
    () =>
      make(
        1571,
        "would rather A than B",
        "than より前の動作を好んでいます。",
        `would rather ${a} than ${b}`,
        rather(y, x),
        rather(x, y),
        x + "のも" + y + "のも避けたい",
        x + "のと" + y + "のとで迷っている",
      ),
    () =>
      make(
        1952,
        "instead of doing",
        "of の後ろは、選択しなかったほうの行動です。",
        `plans to ${a} instead of ${ingB}`,
        instead(y, x),
        instead(x, y),
        x + "ことも" + y + "ことも計画している",
        x + "ことも" + y + "こともやめるつもりだ",
      ),
    () =>
      make(
        1121,
        "not only A but also B",
        "A に加えて B も行うので、両方が含まれます。",
        `will not only ${a} but also ${b}`,
        both(x, y),
        x + "だけで、" + y + "ことはない",
        y + "だけで、" + x + "ことはない",
        x + "ことも" + y + "こともしない",
      ),
    () =>
      make(
        2180,
        "whether to A or B",
        "どちらにするか、まだ結論が出ていません。",
        `hasn't decided whether to ${a} or ${b}`,
        x + "か" + y + "かまだ決めていない",
        x + "か" + y + "かもう決めた",
        x + "代わりに" + y + "ことにした",
        y + "代わりに" + x + "ことにした",
      ),
    () =>
      make(
        394,
        "not A but B",
        "not 以下の A を否定して、but 以下の B を選びます。",
        `decided not to ${a} but to ${b}`,
        x + "のではなく、" + y + "ことにした",
        y + "のではなく、" + x + "ことにした",
        x + "ことも" + y + "こともやめた",
        x + "ことも" + y + "ことも決めた",
      ),
    () =>
      make(
        1328,
        "intend to do",
        "first と then で、予定している二つの行動の順序が分かります。",
        `intends to ${a} first and then ${b}`,
        x + "つもりで、その後に" + y + "予定だ",
        y + "つもりで、その後に" + x + "予定だ",
        x + "つもりだが、" + y + "つもりはない",
        y + "つもりだが、" + x + "つもりはない",
      ),
    () =>
      make(
        1929,
        "consider doing",
        "動名詞で検討の対象を示します。まだ決定ではありません。",
        `is considering ${ingB} rather than ${ingA}`,
        x + "よりも" + y + "ことを検討中だ",
        y + "よりも" + x + "ことを検討中だ",
        x + "代わりに" + y + "ことをすでに決めた",
        y + "代わりに" + x + "ことをすでに決めた",
      ),
    () =>
      make(
        1955,
        "suggest doing",
        "提案された内容と、実際に行われたことを区別しましょう。",
        `suggested ${ingB} instead of ${ingA}`,
        x + "代わりに" + y + "ことを提案した",
        y + "代わりに" + x + "ことを提案した",
        x + "代わりに" + y + "よう命じられた",
        y + "代わりに" + x + "よう命じられた",
      ),
  ][index]();
}

// Surface offsets are kept separately so an inflected form can be highlighted
// even when the linked dictionary headword has a different spelling.
function assemble(frame, seed, lexical) {
  const words = [];
  let english = "",
    start = 0;
  for (const match of frame.english.matchAll(
    /([a-zA-Z_]+)\[(\d+):([^\]]+)\]/g,
  )) {
    english += frame.english.slice(start, match.index);
    const [, tagged, number, meaning] = match;
    const form = tagged.replaceAll("_", " ");
    words.push({ form, number: +number, meaning, offset: english.length });
    english += form;
    start = match.index + match[0].length;
  }
  english += frame.english.slice(start);
  if (!english.endsWith("?")) english += ".";
  const order = shuffle([0, 1, 2, 3], seed);
  const punctuation = english.endsWith("?") ? "？" : "。";
  const translations = lexical
    ? lexicalChoices(frame.choices[0], words, order)
    : { choices: order.map((i) => frame.choices[i]) };
  return {
    english,
    words,
    grammar: frame.grammar,
    number: frame.id,
    hint: frame.hint,
    ...translations,
    choices: translations.choices.map((line) => line + punctuation),
    correct: order.indexOf(0),
  };
}

// Keep all four translations identical except for two meanings. Each
// meaning occurs twice, so neither a single known word nor the frequency
// of a phrase in the options singles out the key. Japanese and English
// word order can differ, so bind slots by DUO number.
function lexicalChoices(template, words, order) {
  const slots = /\[(\d+):([^|\]]+)\|([^\]]+)\]/g;
  const variants = new Map(
    [...template.matchAll(slots)].map(([, id, right, wrong]) => [
      Number(id),
      [right, wrong],
    ]),
  );
  const targets = words.filter((w) => variants.has(w.number));
  if (variants.size !== 2 || targets.length !== 2)
    throw Error("対象語と訳の対応が不正です。");
  const readings = order.map((mask) =>
    targets.map(
      ({ number }, index) => variants.get(number)[(mask >> index) & 1],
    ),
  );
  const choices = readings.map((pair) =>
    template.replace(
      slots,
      (_, id) => pair[targets[0].number === Number(id) ? 0 : 1],
    ),
  );
  return {
    choices,
    readings,
    words: targets,
    related: words.filter((w) => !variants.has(w.number)),
  };
}

const pools = [
  [actions, 4, 12, speakers, null],
  [descriptions, 2, 10, speakers, description],
  [events, 2, 8, teams, sequence],
  [pairs, 2, 8, speakers, contrast],
];
const buildDecks = (lists) =>
  lists.map((list, i) => shuffle(list, 1234567 + i * 7103));
const original = buildDecks(pools.map(([list]) => list));
const current = buildDecks([
  vocabulary.actions,
  vocabulary.descriptions,
  vocabulary.events,
  vocabulary.pairs,
]);

// A learner may upgrade mid-day, or sync a mix of versions. Generate the
// same slot order and use the recorded edition for answered slots only.
export function questionsFor(date, answers = []) {
  const d = Date.parse(date + "T00:00Z") / 86400000;
  const cycle = Math.floor(d / 12),
    slot = mod(d, 12);
  const questions = [];
  const positions = shuffle(
    Array.from({ length: tenLimit }, (_, i) => i),
    d * 731,
  );
  for (const [pool, [, take, count, people, build]] of pools.entries()) {
    for (let i = 0; i < take; i++) {
      // Rotate the columns at different rates so a familiar situation
      // returns alongside different ones in the next 12-day block.
      const pos = mod(slot + cycle * mod(pool * 2 + i, 5), 12) * take + i;
      const answer = answers[positions.indexOf(questions.length)];
      const lexical = !answer || answer.edition === tenEdition;
      const scene = (lexical ? current : original)[pool][pos];
      const generate =
        build || (mod(cycle, 2) === i % 2 ? intention : interaction);
      const frame = mod(pos + (build ? cycle : Math.floor(cycle / 2)), count);
      const person =
        people[
          mod(pos + pool * 3 + cycle + Math.floor(cycle / count), people.length)
        ];
      questions.push(
        assemble(
          generate(scene, person, frame),
          d * 719 + questions.length * 7107,
          lexical,
        ),
      );
    }
  }
  return positions.map((i) => questions[i]);
}
