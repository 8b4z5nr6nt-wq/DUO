// Two independent lexical decisions per scene. English [id:gloss] tags
// identify the headwords. Each Japanese [id:translation|alternative] slot
// must work with either reading of the other slot, including its particles.
// The order is fixed for replay. It also keeps all 20 daily targets
// distinct through every rotation of the 12-day decks.
export const actions = [
  [
    "preserve[1058:保存する] the historic[273:歴史的に重要な] buildings",
    "[273:歴史的な|近代的な]建物を[1058:保存|解体]",
  ],
  [
    "confirm[1394:確認する] the reservation[1395:予約]",
    "[1395:予約|契約]を[1394:確認|変更]",
  ],
  [
    "accept[1871:受け入れる] the conditions[2177:条件]",
    "[2177:条件|要求]を[1871:受諾|拒否]",
  ],
  [
    "translate[58:翻訳する] the article[80:記事]",
    "[80:記事|手紙]を[58:翻訳|要約]",
  ],
  [
    "postpone[2519:延期する] the conference[296:会議]",
    "[296:会議|式典]を[2519:延期|中止]",
  ],
  [
    "estimate[1331:見積もる] the damage[1086:被害]",
    "[1086:被害額|修理費]を[1331:試算|公表]",
  ],
  [
    "conduct[1042:実施する] a survey[2077:調査]",
    "[2077:調査|実験]を[1042:実施|提案]",
  ],
  [
    "purchase[112:購入する] the furniture[586:家具]",
    "[586:家具|家電]を[112:購入|売却]",
  ],
  [
    "record the temperature[808:温度] of the soil[1140:土壌]",
    "[1140:土壌|水]の[808:温度|酸性度]を記録",
  ],
  [
    "revise[1912:修正する] the budget[2104:予算]",
    "[2104:予算|日程]を[1912:修正|承認]",
  ],
  [
    "adopt[1956:採用する] a new strategy[1260:戦略]",
    "新しい[1260:戦略|制度]を[1956:採用|提案]",
  ],
  [
    "distribute[1376:配布する] the questionnaires[1375:質問票]",
    "[1375:質問票|申込書]を[1376:配布|回収]",
  ],
  [
    "interview[1697:取材する] the author[1911:著者]",
    "[1911:著者|編集者]に[1697:取材|謝罪]",
  ],
  [
    "introduce[832:紹介する] the guest speaker to the audience[1618:聴衆]",
    "[1618:聴衆|審査員]にゲスト講演者を[832:紹介|推薦]",
  ],
  [
    "collect[1775:集める] evidence[1874:証拠]",
    "[1874:証拠|情報]を[1775:収集|分析]",
  ],
  [
    "protect[628:保護する] the whales[264:クジラ]",
    "[264:クジラ|イルカ]を[628:保護|観察]",
  ],
  [
    "calculate[761:計算する] the cost[2248:費用]",
    "[2248:費用|利益]を[761:計算|公表]",
  ],
  [
    "prepare[1038:用意する] a meal[1438:食事]",
    "[1438:食事|飲み物]を[1038:用意|注文]",
  ],
  [
    "replace[1289:交換する] the battery[1418:電池]",
    "[1418:電池|電球]を[1289:交換|点検]",
  ],
  [
    "attend[2535:出席する] the lecture[1621:講義]",
    "[1621:講義|会議]に[2535:出席|遅刻]",
  ],
  [
    "inspect[479:点検する] the equipment[1253:機材]",
    "[1253:機材|車両]を[479:点検|修理]",
  ],
  [
    "review[149:見直す] the regulations[627:規則]",
    "[627:規則|方針]を[149:再検討|廃止]",
  ],
  [
    "observe[2364:観察する] the birds from the shore[568:岸]",
    "[568:岸|船上]から鳥を[2364:観察|撮影]",
  ],
  [
    "repeat[2213:繰り返す] the experiment[1044:実験]",
    "[1044:実験|調査]を[2213:再度実施|中断]",
  ],
  [
    "obtain[1682:入手する] tickets for the exhibition[2214:展覧会]",
    "[2214:展覧会|演奏会]の入場券を[1682:入手|販売]",
  ],
  [
    "examine[1886:精査する] the document[1889:文書]",
    "[1889:文書|図面]を[1886:精査|複製]",
  ],
  [
    "skip[680:欠席する] the workshop[1686:講習会]",
    "[1686:講習会|説明会]を[680:欠席|主催]",
  ],
  [
    "announce[138:発表する] the results of the election[1792:選挙]",
    "[1792:選挙|調査]の結果を[138:発表|予測]",
  ],
  [
    "explore[2238:探検する] the forest[1089:森林]",
    "[1089:森林|洞窟]を[2238:探検|撮影]",
  ],
  [
    "display[89:展示する] the antiques[305:骨董品]",
    "[305:骨董品|工芸品]を[89:展示|保管]",
  ],
  [
    "compare[1309:比較する] the two methods[1241:方法]",
    "二つの[1241:方法|理論]を[1309:比較|併用]",
  ],
  [
    "support[436:支援する] the organization[1074:団体]",
    "[1074:団体|候補者]を[436:支援|批判]",
  ],
  [
    "remove[1301:撤去する] the machinery[1288:機械類]",
    "[1288:機械類|家具]を[1301:撤去|設置]",
  ],
  [
    "submit[1673:提出する] the application to the committee[1106:委員会]",
    "[1106:委員会|事務局]に申請書を[1673:提出|再送]",
  ],
  [
    "publish[53:出版する] a collection of essays[727:随筆]",
    "[727:随筆集|詩集]を[53:出版|翻訳]",
  ],
  [
    "check[334:確認する] the exits[1453:出口]",
    "[1453:出口|入口]を[334:確認|閉鎖]",
  ],
  [
    "announce[138:発表する] the winners of the awards[1610:賞]",
    "[1610:賞の受賞者|大会の優勝者]を[138:発表|推薦]",
  ],
  [
    "operate[184:操作する] the device[185:装置]",
    "[185:装置|車両]を[184:操作|修理]",
  ],
  [
    "expand[1049:拡張する] the factory[1281:工場]",
    "[1281:工場|倉庫]を[1049:拡張|移転]",
  ],
  [
    "repair[783:修理する] the vehicle[478:車両]",
    "[478:車両|機械]を[783:修理|交換]",
  ],
  [
    "use the satellite[1111:人工衛星] to track the typhoon[1177:台風]",
    "[1111:人工衛星|航空機]を使って[1177:台風|船団]を追跡",
  ],
  [
    "explain[347:説明する] the rules[558:規則] of the game",
    "試合の[558:規則|結果]を[347:説明|確認]",
  ],
  [
    "investigate the cause[458:原因] of the accident[450:事故]",
    "[450:事故|火災]の[458:原因|被害状況]を調査",
  ],
  [
    "export[613:輸出する] the materials[612:材料]",
    "[612:材料|製品]を[613:輸出|輸入]",
  ],
  [
    "abandon[619:放棄する] the project[1877:計画]",
    "[1877:計画|任務]を[619:放棄|遂行]",
  ],
  [
    "analyze[467:分析する] the data[1804:データ]",
    "[1804:データ|試料]を[467:分析|収集]",
  ],
  [
    "avoid[993:避ける] the crowded hall[90:ホール]",
    "混雑した[90:ホール|広場]を[993:避けて移動|通って移動]",
  ],
  [
    "warn[1118:警告する] the residents[1170:住民]",
    "[1170:住民|観光客]に[1118:警告|謝罪]",
  ],
];

export const descriptions = [
  [
    "The weather forecast[1176:予報]",
    "accurate[1806:正確な]",
    "[1176:天気予報|天気図]",
    "[1806:正確|大まか]",
  ],
  [
    "The delivery[322:配達] system",
    "efficient[1287:効率的な]",
    "[322:配送|予約]システム",
    "[1287:効率的|経済的]",
  ],
  [
    "The structure[288:構造] of the roof",
    "complex[290:複雑な]",
    "屋根の[288:構造|模様]",
    "[290:複雑|独特]",
  ],
  [
    "The design of the device[185:装置]",
    "practical[778:実用的な]",
    "[185:装置|家具]のデザイン",
    "[778:実用的|独創的]",
  ],
  [
    "The supply of water at the shelter[650:避難所]",
    "adequate[1208:十分な]",
    "[650:避難所|診療所]の水の供給量",
    "[1208:十分|安定的]",
  ],
  [
    "The departure[1401:出発] time",
    "flexible[1957:柔軟な]",
    "[1401:出発|集合]時刻",
    "[1957:変更可能|固定]",
  ],
  [
    "The location of the apartment[587:アパート]",
    "convenient[1205:便利な]",
    "[587:アパート|事務所]の立地",
    "[1205:便利|理想的]",
  ],
  [
    "The training program[1932:プログラム]",
    "challenging[1748:やりがいのある]",
    "研修の[1932:プログラム|実技試験]",
    "[1748:やりがいのあるもの|単調なもの]",
  ],
  [
    "The rail network[1066:網]",
    "vast[800:広大な]",
    "鉄道[1066:網|用地]",
    "[800:広大|小規模]",
  ],
  [
    "The role[1076:役割] of the editor",
    "crucial[661:極めて重要な]",
    "編集者の[1076:役割|権限]",
    "[661:極めて重要|限定的]",
  ],
  [
    "The proposed solution[400:解決策]",
    "appropriate[1517:適切な]",
    "提案された[400:解決策|日程]",
    "[1517:適切|具体的]",
  ],
  [
    "The fabric[504:生地] used here",
    "excellent[1240:優れた]",
    "ここで使われる[504:生地|糸]",
    "[1240:上等|均一]",
  ],
  [
    "The annual loss[1332:損失]",
    "considerable[1649:かなりの]",
    "年間の[1332:損失|利益]",
    "[1649:かなりの額|わずかな額]",
  ],
  [
    "The annual[295:年に一度の] event",
    "boring[908:退屈な]",
    "[295:年に一度|月に一度]の催し",
    "[908:退屈なもの|刺激的なもの]",
  ],
  [
    "The working environment[1105:環境]",
    "ideal[1767:理想的な]",
    "職場の[1105:環境|立地]",
    "[1767:理想的|平均的]",
  ],
  [
    "The testimony[1898:証言] in the case",
    "unusual[1236:珍しい]",
    "その事件の[1898:証言|判決]",
    "[1236:異例のもの|妥当なもの]",
  ],
  [
    "The rise in income[1207:収入]",
    "significant[654:著しい]",
    "[1207:収入|支出]の増加",
    "[654:顕著|一時的]",
  ],
  [
    "The job[1696:仕事] at the hotel",
    "temporary[1350:一時的な]",
    "ホテルでの[1696:仕事|研修]",
    "[1350:一時的なもの|定期的なもの]",
  ],
  [
    "The conference room at the branch[1316:支店]",
    "available[324:空いている]",
    "[1316:支店|本店]の会議室",
    "[324:利用可能|改装中]",
  ],
  [
    "The tax[312:税金] system",
    "fair[13:公平な]",
    "[312:税制|選挙制度]",
    "[13:公平|合理的]",
  ],
  [
    "The punishment[349:罰]",
    "severe[1085:厳しい]",
    "その[349:処罰|規制]",
    "[1085:厳しいもの|形式的なもの]",
  ],
  [
    "The design of the facility[1429:施設]",
    "attractive[1198:魅力的な]",
    "その[1429:施設|住宅]のデザイン",
    "[1198:魅力的|実用的]",
  ],
  [
    "The task of each employee[1351:従業員]",
    "essential[1567:不可欠な]",
    "各[1351:従業員|管理者]の仕事",
    "[1567:不可欠なもの|補助的なもの]",
  ],
  [
    "The procedure for changing a reservation[1395:予約]",
    "complicated[731:複雑な]",
    "[1395:予約|契約]変更の手続き",
    "[731:複雑|簡単]",
  ],
];

export const events = [
  [
    "the package[1407:小包] {arrives/arrived}",
    "[1407:小包|封筒]が届{く/いた/かない}",
    "check[334:確認する] the contents",
    "中身を[334:確認|撮影]",
  ],
  [
    "the committee[1106:委員会] {approves/approved} the plan",
    "[1106:委員会|取締役会]が計画を承認{する/した/しない}",
    "obtain[1682:入手する] the supplies",
    "備品を[1682:入手|配布]",
  ],
  [
    "the deadline[740:締め切り] {passes/passed}",
    "[740:締め切り|発表日]を過ぎ{る/た/ない}",
    "count[842:数える] the applications",
    "応募書類を[842:集計|処分]",
  ],
  [
    "the earthquake[1166:地震] {ends/ended}",
    "[1166:地震|停電]が終わ{る/った/らない}",
    "leave the factory[1281:工場]",
    "[1281:工場|事務所]から退出",
  ],
  [
    "the last[862:最後の] guest {leaves/left}",
    "[862:最後|最初]の客が帰{る/った/らない}",
    "clean the hall[90:ホール]",
    "[90:ホール|控室]を清掃",
  ],
  [
    "the fog {clears/cleared}",
    "霧が晴れ{る/た/ない}",
    "photograph the coast[1181:海岸] from the volcano[1148:火山]",
    "[1148:火山|展望台]から[1181:海岸|湖]を撮影",
  ],
  [
    "the debate[2141:討論] {ends/ended}",
    "[2141:討論|演説]が終わ{る/った/らない}",
    "take a vote[361:投票]",
    "[361:投票|採点]",
  ],
  [
    "the ship {docks/docked}",
    "船が接岸{する/した/しない}",
    "guide the passengers[462:乗客] to the shelter[650:避難所]",
    "[462:乗客|乗組員]を[650:避難所|待合室]に誘導",
  ],
  [
    "the equipment[1253:機材] {arrives/arrived}",
    "[1253:機材|資料]が届{く/いた/かない}",
    "start the broadcast[2031:放送]",
    "[2031:放送|録音]を開始",
  ],
  [
    "the road {opens/opened}",
    "道路が開通{する/した/しない}",
    "deliver aid[645:援助] to the refugees[2073:難民]",
    "[2073:難民|救援隊]に[645:支援物資|連絡文書]を配送",
  ],
  [
    "the interview[1697:面接] {ends/ended}",
    "[1697:面接|筆記試験]が終わ{る/った/らない}",
    "evaluate the candidate[1789:候補者]",
    "[1789:候補者|試験官]を評価",
  ],
  [
    "the test results[1304:結果] {arrive/arrived}",
    "検査[1304:結果|依頼]が届{く/いた/かない}",
    "contact the client[222:依頼人]",
    "[222:依頼人|代理人]に連絡",
  ],
  [
    "the customer[325:顧客] {agrees/agreed}",
    "[325:顧客|責任者]が同意{する/した/しない}",
    "sign[602:署名する] the contract",
    "契約書に[602:署名|押印]",
  ],
  [
    "the shop {opens/opened}",
    "店が開店{する/した/しない}",
    "purchase[112:購入する] a novel[48:小説]",
    "[48:小説|辞書]を[112:購入|予約]",
  ],
  [
    "the plane[451:飛行機] {lands/landed}",
    "[451:飛行機|ヘリコプター]が着陸{する/した/しない}",
    "start unloading the cargo[2199:貨物]",
    "[2199:貨物|郵便物]の荷下ろしを開始",
  ],
  [
    "the train {reaches/reached} its destination[1391:目的地]",
    "列車が[1391:目的地|中継地点]に到着{する/した/しない}",
    "contact[1690:連絡する] the driver",
    "運転士に[1690:連絡|感謝]",
  ],
  [
    "the temperature[808:気温] {drops/dropped}",
    "[808:気温|湿度]が下が{る/った/らない}",
    "resume work at the construction[1282:建設] site",
    "[1282:建設|発掘]現場での作業を再開",
  ],
  [
    "the drought[1084:干ばつ] {ends/ended}",
    "[1084:干ばつ|雨季]が終わ{る/った/らない}",
    "check the condition of the crops[1087:作物]",
    "[1087:作物|貯水池]の状態を確認",
  ],
  [
    "the policy[143:方針] {changes/changed}",
    "[143:方針|責任者]が変わ{る/った/らない}",
    "revise[1912:改訂する] the handbook",
    "手引きを[1912:改訂|廃棄]",
  ],
  [
    "the class {ends/ended}",
    "授業が終わ{る/った/らない}",
    "discuss[2387:話し合う] the assignment[714:課題]",
    "[714:課題|成績]について[2387:議論|質問]",
  ],
  [
    "the storm {passes/passed}",
    "嵐が過ぎ{る/た/ない}",
    "inspect[479:点検する] the plant[178:工場]",
    "[178:工場|倉庫]を[479:点検|清掃]",
  ],
  [
    "the rain {stops/stopped}",
    "雨がや{む/んだ/まない}",
    "start the outdoor performance[1606:公演] for the residents[1170:住民]",
    "[1170:住民|観光客]向けの野外[1606:公演|上映会]を開始",
  ],
  [
    "the sun {sets/set}",
    "日が沈{む/んだ/まない}",
    "observe[2364:観察する] the planet[1060:惑星]",
    "[1060:惑星|衛星]を[2364:観察|撮影]",
  ],
  [
    "the final race {ends/ended}",
    "最終レースが終わ{る/った/らない}",
    "announce[138:発表する] the results[1304:結果]",
    "[1304:結果|賞金額]を[138:発表|確認]",
  ],
];

export const pairs = [
  [
    "participate in the debate[2141:討論]",
    "write an article[80:記事]",
    "[2141:討論|選挙]に参加する",
    "[80:記事|報告書]を書く",
  ],
  [
    "inspect[479:点検する] the roof",
    "replace[1289:交換する] the windows",
    "屋根を[479:点検|修理]する",
    "窓を[1289:交換|清掃]する",
  ],
  [
    "collect[1775:集める] new data",
    "analyze[467:分析する] the old data",
    "新しいデータを[1775:収集|公開]する",
    "古いデータを[467:分析|整理]する",
  ],
  [
    "organize a meeting[365:会合]",
    "publish[53:出版する] a guidebook",
    "[365:会合|講習会]を開く",
    "案内書を[53:出版|翻訳]する",
  ],
  [
    "question the detective[1896:刑事]",
    "record the interview[1697:面接]",
    "[1896:刑事|容疑者]に質問する",
    "[1697:面接|会議]を録音する",
  ],
  [
    "learn the local language[2260:言語]",
    "study the history of the region[1128:地域]",
    "現地の[2260:言語|作法]を学ぶ",
    "その[1128:地域|民族]の歴史を研究する",
  ],
  [
    "reduce[1372:減らす] waste",
    "increase[85:増やす] production",
    "廃棄物を[1372:減らす|再利用する]",
    "生産量を[85:増やす|維持する]",
  ],
  [
    "translate[58:翻訳する] the poem",
    "write an essay[727:随筆]",
    "詩を[58:翻訳|暗記]する",
    "[727:随筆|小説]を書く",
  ],
  [
    "protect the forest[1089:森林]",
    "clean the coast[1181:海岸]",
    "[1089:森林|草原]を守る",
    "[1181:海岸|河岸]を清掃する",
  ],
  [
    "observe the wildlife[1077:野生生物]",
    "draw the volcano[1148:火山]",
    "[1077:野生生物|天体]を観察する",
    "[1148:火山|渓谷]の絵を描く",
  ],
  [
    "prepare the meal[1438:食事]",
    "wash the dishes[562:皿]",
    "[1438:食事|飲み物]を用意する",
    "[562:皿|鍋]を洗う",
  ],
  [
    "expand[1049:拡張する] the library",
    "build a new research[207:研究] center",
    "図書館を[1049:拡張|移転]する",
    "新しい[207:研究|研修]施設を建てる",
  ],
  [
    "read poetry[52:詩]",
    "study literature[70:文学]",
    "[52:詩|伝記]を読む",
    "[70:文学|哲学]を学ぶ",
  ],
  [
    "explore the caves[2281:洞窟]",
    "visit the monument[2000:記念碑]",
    "[2281:洞窟|遺跡]を探検する",
    "[2000:記念碑|神殿]を訪ねる",
  ],
  [
    "interview the victim[474:被害者]",
    "consult the attorney[217:弁護士]",
    "[474:被害者|目撃者]に話を聞く",
    "[217:弁護士|医師]に相談する",
  ],
  [
    "explain the theory[267:理論]",
    "demonstrate the technique[259:技術]",
    "[267:理論|目的]を説明する",
    "[259:技術|手順]を実演する",
  ],
  [
    "invite the author[1911:著者]",
    "interview the representative[293:代表者]",
    "[1911:著者|編集者]を招く",
    "[293:代表者|担当者]に取材する",
  ],
  [
    "support local farmers[204:農家]",
    "import[609:輸入する] more rice",
    "地元の[204:農家|漁師]を支援する",
    "米の[609:輸入|輸出]を増やす",
  ],
  [
    "visit the exhibition[2214:展覧会]",
    "listen to a lecture[1621:講演]",
    "[2214:展覧会|博物館]に行く",
    "[1621:講演|討論]を聞く",
  ],
  [
    "review the budget[2104:予算]",
    "revise[1912:修正する] the schedule",
    "[2104:予算|契約]を見直す",
    "日程を[1912:修正|確定]する",
  ],
  [
    "repair[783:修理する] the bikes",
    "buy new tools[1268:道具]",
    "自転車を[783:修理|売却]する",
    "新しい[1268:道具|部品]を買う",
  ],
  [
    "design the advertisement[1278:広告]",
    "direct the performance[1606:公演]",
    "[1278:広告|衣装]をデザインする",
    "[1606:公演|式典]を演出する",
  ],
  [
    "predict the outcome[1791:結果]",
    "discuss the risks[640:危険性]",
    "[1791:結果|費用]を予測する",
    "[640:危険性|利点]について話し合う",
  ],
  [
    "visit the ancient[2218:古代の] ruins",
    "tour the capital[1169:首都]",
    "[2218:古代|中世]の遺跡を訪れる",
    "[1169:首都|港町]を巡る",
  ],
];
