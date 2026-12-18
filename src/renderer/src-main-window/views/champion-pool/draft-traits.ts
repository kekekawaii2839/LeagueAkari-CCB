/*
 * Hand-reviewed draft tags for every champion in the CommunityDragon catalog (patch 16.24),
 * judged from usual lanes and builds; control effects were checked against ability text. The
 * tags are for display only: the BP page shows them on champion cards and draws no conclusion
 * about a lineup from them. The dimensions are independent. A `null` dimension or an
 * unlisted (e.g. newly released) champion is unknown and shows no tag for it. Riot's class tags
 * (fighter, tank, ...) decide nothing here. Per-tag reasons and changes: docs/fork/README.md.
 *
 * Front line: who can be the team's first contact.
 * - primary: the usual build is tank or tank-support items and the kit keeps the champion in
 *   front for the whole fight, so it can be the only front line (Malphite, Ornn, Leona, Galio).
 * - situational: fights in front or starts fights and absorbs some damage, but only through
 *   cooldowns, healing, a lead or a damage-first build, or it engages and then leaves:
 *   juggernauts, divers, drain mages and semi-tank engage supports (Vi, Xin Zhao, Darius,
 *   Swain, Thresh). Never a stable front line on its own.
 * - none: carries, assassins, skirmishers and duelists, mages and enchanters (Varus, Fiora,
 *   Riven, Yasuo, Lulu).
 *
 * Damage: the share the usual build contributes to the team's damage.
 * - magic / physical: mostly that type. mixed: both are a large, reliable share (Jax, Yone,
 *   Kog'Maw). variable: depends on a build choice common either way (Varus, Shaco, Udyr).
 * - low: tanks and utility supports, whose ability damage is a small share of the team's damage
 *   whatever its type (Leona). Galio, Karma and mage supports keep their damage type because
 *   their usual builds include damage items.
 *
 * Hard control: a stun, root, knock-up, knock-back, pull, taunt, charm, fear, sleep, polymorph
 * or suppression in the kit that lands on enemy champions. Effects limited to minions and
 * monsters (Sejuani W, Graves's passive, Aatrox R's fear) do not count; nor do slows, silences,
 * blinds, grounding, walls or a stun that only answers enemy control (Fiora W). The best
 * control in the kit decides:
 * - reliable: the control locks onto the enemy champion and cannot miss once cast: targeted
 *   abilities (Pantheon W, Malzahar R, Vi R), targeted pushes even without a wall (Jayce's
 *   hammer E, Vayne E, Poppy E) and empowered attacks (Leona Q, Renekton W, Twisted Fate's gold
 *   card). A targeted cast that first needs stacks still counts, because once it can be cast it
 *   lands (Annie's stun, Sejuani E, Tahm Kench R).
 * - unreliable: everything else, because it can miss: skillshots, areas around the caster or in
 *   a cone or line (Amumu R, Darius E, Syndra E), ground-targeted or delayed areas and traps
 *   (Brand Q, Caitlyn W, Malphite R), and targeted control the enemy can still escape or that
 *   needs an ally (Nocturne E and Karma W tethers, Evelynn W's delay, Kalista R).
 * - none: no hard control.
 *
 * Carry: in its usual lane and build the champion needs resources and is a source the team
 * relies on for its damage: marksmen in their carry lane, mages carrying sustained or late-game
 * damage (Azir, Cassiopeia, Orianna, Kassadin, Mel, Ziggs), burst mages carrying mid (Syndra,
 * Veigar, Ahri), jungle carries (Kindred, Graves, Lillia, Viego, Kayn, Shyvana) and late-game
 * melee carries (Master Yi, Jax, Yasuo). Not: assassins and pick mages (Zed, Talon, Kha'Zix,
 * LeBlanc, Zoe, Aurora), other poke mages (Xerath, Vel'Koz), divers, fighters and
 * split-pushing duelists (Fiora), marksman supports (Senna). Champions without the tag show
 * nothing for it.
 *
 * Unknown on purpose: Kayn's control (only the Darkin form has a knock-up) and reworked Shyvana's
 * damage (her common build is not yet established).
 */
type Damage = 'magic' | 'physical' | 'mixed' | 'variable' | 'low'
export type Frontline = 'primary' | 'situational' | 'none'
export type Control = 'reliable' | 'unreliable' | 'none'

// [front line, damage, hard control], by champion id.
const traits: Partial<Record<number, readonly [Frontline, Damage | null, Control | null]>> = {
  1: ['none', 'magic', 'reliable'], // 安妮 Annie
  2: ['situational', 'physical', 'none'], // 奥拉夫 Olaf
  3: ['primary', 'magic', 'unreliable'], // 加里奥 Galio
  4: ['none', 'magic', 'reliable'], // 崔斯特 Twisted Fate
  5: ['situational', 'physical', 'reliable'], // 赵信 Xin Zhao
  6: ['situational', 'physical', 'unreliable'], // 厄加特 Urgot
  7: ['none', 'magic', 'unreliable'], // 乐芙兰 LeBlanc
  8: ['none', 'magic', 'none'], // 弗拉基米尔 Vladimir
  9: ['none', 'magic', 'reliable'], // 费德提克 Fiddlesticks
  10: ['none', 'magic', 'none'], // 凯尔 Kayle
  11: ['none', 'physical', 'none'], // 易 Master Yi
  12: ['primary', 'low', 'reliable'], // 阿利斯塔 Alistar
  13: ['none', 'magic', 'reliable'], // 瑞兹 Ryze
  14: ['primary', 'low', 'unreliable'], // 赛恩 Sion
  15: ['none', 'physical', 'none'], // 希维尔 Sivir
  16: ['none', 'low', 'unreliable'], // 索拉卡 Soraka
  17: ['none', 'magic', 'none'], // 提莫 Teemo
  18: ['none', 'physical', 'reliable'], // 崔丝塔娜 Tristana
  19: ['situational', 'mixed', 'unreliable'], // 沃里克 Warwick
  20: ['situational', 'magic', 'unreliable'], // 努努和威朗普 Nunu & Willump
  21: ['none', 'physical', 'none'], // 厄运小姐 Miss Fortune
  22: ['none', 'physical', 'unreliable'], // 艾希 Ashe
  23: ['none', 'physical', 'none'], // 泰达米尔 Tryndamere
  24: ['situational', 'mixed', 'unreliable'], // 贾克斯 Jax
  25: ['none', 'magic', 'unreliable'], // 莫甘娜 Morgana
  26: ['none', 'low', 'unreliable'], // 基兰 Zilean
  27: ['situational', 'magic', 'reliable'], // 辛吉德 Singed
  28: ['none', 'magic', 'unreliable'], // 伊芙琳 Evelynn
  29: ['none', 'physical', 'none'], // 图奇 Twitch
  30: ['none', 'magic', 'none'], // 卡尔萨斯 Karthus
  31: ['primary', 'low', 'unreliable'], // 科加斯 Cho'Gath
  32: ['primary', 'low', 'unreliable'], // 阿木木 Amumu
  33: ['primary', 'low', 'reliable'], // 拉莫斯 Rammus
  34: ['none', 'magic', 'unreliable'], // 艾尼维亚 Anivia
  35: ['none', 'variable', 'unreliable'], // 萨科 Shaco
  36: ['primary', 'low', 'none'], // 蒙多医生 Dr. Mundo
  37: ['none', 'low', 'unreliable'], // 娑娜 Sona
  38: ['none', 'magic', 'none'], // 卡萨丁 Kassadin
  39: ['situational', 'physical', 'unreliable'], // 艾瑞莉娅 Irelia
  40: ['none', 'low', 'unreliable'], // 迦娜 Janna
  41: ['none', 'physical', 'none'], // 普朗克 Gangplank
  42: ['none', 'physical', 'none'], // 库奇 Corki
  43: ['none', 'magic', 'unreliable'], // 卡尔玛 Karma
  44: ['primary', 'low', 'unreliable'], // 塔里克 Taric
  45: ['none', 'magic', 'unreliable'], // 维迦 Veigar
  48: ['situational', 'physical', 'unreliable'], // 特朗德尔 Trundle
  50: ['situational', 'magic', 'unreliable'], // 斯维因 Swain
  51: ['none', 'physical', 'unreliable'], // 凯特琳 Caitlyn
  53: ['situational', 'low', 'reliable'], // 布里茨 Blitzcrank
  54: ['primary', 'low', 'unreliable'], // 墨菲特 Malphite
  55: ['none', 'magic', 'none'], // 卡特琳娜 Katarina
  56: ['none', 'physical', 'unreliable'], // 魔腾 Nocturne
  57: ['primary', 'low', 'reliable'], // 茂凯 Maokai
  58: ['situational', 'physical', 'reliable'], // 雷克顿 Renekton
  59: ['situational', 'physical', 'unreliable'], // 嘉文四世 Jarvan IV
  60: ['none', 'magic', 'unreliable'], // 伊莉丝 Elise
  61: ['none', 'magic', 'unreliable'], // 奥莉安娜 Orianna
  62: ['situational', 'physical', 'unreliable'], // 孙悟空 Wukong
  63: ['none', 'magic', 'unreliable'], // 布兰德 Brand
  64: ['situational', 'physical', 'reliable'], // 李青 Lee Sin
  67: ['none', 'physical', 'reliable'], // 薇恩 Vayne
  68: ['none', 'magic', 'none'], // 兰博 Rumble
  69: ['none', 'magic', 'unreliable'], // 卡西奥佩娅 Cassiopeia
  72: ['primary', 'low', 'unreliable'], // 斯卡纳 Skarner
  74: ['none', 'magic', 'unreliable'], // 黑默丁格 Heimerdinger
  75: ['situational', 'physical', 'none'], // 内瑟斯 Nasus
  76: ['none', 'magic', 'none'], // 奈德丽 Nidalee
  77: ['situational', 'variable', 'reliable'], // 乌迪尔 Udyr
  78: ['primary', 'low', 'reliable'], // 波比 Poppy
  79: ['situational', 'magic', 'unreliable'], // 古拉加斯 Gragas
  80: ['situational', 'physical', 'reliable'], // 潘森 Pantheon
  81: ['none', 'physical', 'none'], // 伊泽瑞尔 Ezreal
  82: ['situational', 'magic', 'unreliable'], // 莫德凯撒 Mordekaiser
  83: ['situational', 'physical', 'none'], // 约里克 Yorick
  84: ['none', 'magic', 'none'], // 阿卡丽 Akali
  85: ['none', 'magic', 'unreliable'], // 凯南 Kennen
  86: ['situational', 'physical', 'none'], // 盖伦 Garen
  89: ['primary', 'low', 'reliable'], // 蕾欧娜 Leona
  90: ['none', 'magic', 'reliable'], // 玛尔扎哈 Malzahar
  91: ['none', 'physical', 'none'], // 泰隆 Talon
  92: ['none', 'physical', 'unreliable'], // 锐雯 Riven
  96: ['none', 'mixed', 'none'], // 克格莫 Kog'Maw
  98: ['primary', 'low', 'unreliable'], // 慎 Shen
  99: ['none', 'magic', 'unreliable'], // 拉克丝 Lux
  101: ['none', 'magic', 'unreliable'], // 泽拉斯 Xerath
  102: ['situational', null, 'unreliable'], // 希瓦娜 Shyvana
  103: ['none', 'magic', 'unreliable'], // 阿狸 Ahri
  104: ['none', 'physical', 'none'], // 格雷福斯 Graves
  105: ['none', 'magic', 'unreliable'], // 菲兹 Fizz
  106: ['situational', 'mixed', 'reliable'], // 沃利贝尔 Volibear
  107: ['none', 'physical', 'unreliable'], // 雷恩加尔 Rengar
  110: ['none', 'variable', 'unreliable'], // 韦鲁斯 Varus
  111: ['primary', 'low', 'reliable'], // 诺提勒斯 Nautilus
  112: ['none', 'magic', 'unreliable'], // 维克托 Viktor
  113: ['primary', 'low', 'reliable'], // 瑟庄妮 Sejuani
  114: ['none', 'physical', 'none'], // 菲奥娜 Fiora
  115: ['none', 'magic', 'unreliable'], // 吉格斯 Ziggs
  117: ['none', 'low', 'reliable'], // 璐璐 Lulu
  119: ['none', 'physical', 'unreliable'], // 德莱文 Draven
  120: ['situational', 'physical', 'reliable'], // 赫卡里姆 Hecarim
  121: ['none', 'physical', 'none'], // 卡兹克 Kha'Zix
  122: ['situational', 'physical', 'unreliable'], // 德莱厄斯 Darius
  126: ['none', 'physical', 'reliable'], // 杰斯 Jayce
  127: ['none', 'magic', 'reliable'], // 丽桑卓 Lissandra
  131: ['none', 'magic', 'unreliable'], // 黛安娜 Diana
  133: ['none', 'physical', 'reliable'], // 奎因 Quinn
  134: ['none', 'magic', 'unreliable'], // 辛德拉 Syndra
  136: ['none', 'magic', 'unreliable'], // 奥瑞利安·索尔 Aurelion Sol
  141: ['none', 'physical', null], // 凯隐 Kayn
  142: ['none', 'magic', 'unreliable'], // 佐伊 Zoe
  143: ['none', 'magic', 'unreliable'], // 婕拉 Zyra
  145: ['none', 'physical', 'none'], // 卡莎 Kai'Sa
  147: ['none', 'magic', 'unreliable'], // 萨勒芬妮 Seraphine
  150: ['situational', 'physical', 'unreliable'], // 纳尔 Gnar
  154: ['primary', 'low', 'unreliable'], // 扎克 Zac
  157: ['none', 'physical', 'unreliable'], // 亚索 Yasuo
  161: ['none', 'magic', 'unreliable'], // 维克兹 Vel'Koz
  163: ['none', 'magic', 'unreliable'], // 塔莉垭 Taliyah
  164: ['situational', 'physical', 'unreliable'], // 卡蜜尔 Camille
  166: ['none', 'physical', 'none'], // 阿克尚 Akshan
  200: ['none', 'physical', 'unreliable'], // 卑尔维斯 Bel'Veth
  201: ['primary', 'low', 'unreliable'], // 布隆 Braum
  202: ['none', 'physical', 'unreliable'], // 烬 Jhin
  203: ['none', 'physical', 'none'], // 千珏 Kindred
  221: ['none', 'physical', 'none'], // 泽丽 Zeri
  222: ['none', 'physical', 'unreliable'], // 金克丝 Jinx
  223: ['primary', 'low', 'reliable'], // 塔姆 Tahm Kench
  233: ['situational', 'physical', 'reliable'], // 贝蕾亚 Briar
  234: ['none', 'physical', 'unreliable'], // 佛耶戈 Viego
  235: ['none', 'physical', 'unreliable'], // 赛娜 Senna
  236: ['none', 'physical', 'none'], // 卢锡安 Lucian
  238: ['none', 'physical', 'none'], // 劫 Zed
  240: ['situational', 'physical', 'unreliable'], // 克烈 Kled
  245: ['none', 'magic', 'unreliable'], // 艾克 Ekko
  246: ['none', 'physical', 'unreliable'], // 奇亚娜 Qiyana
  254: ['situational', 'physical', 'reliable'], // 蔚 Vi
  266: ['situational', 'physical', 'unreliable'], // 亚托克斯 Aatrox
  267: ['none', 'low', 'unreliable'], // 娜美 Nami
  268: ['none', 'magic', 'unreliable'], // 阿兹尔 Azir
  350: ['none', 'low', 'none'], // 悠米 Yuumi
  360: ['none', 'physical', 'none'], // 莎弥拉 Samira
  412: ['situational', 'low', 'unreliable'], // 锤石 Thresh
  420: ['situational', 'physical', 'none'], // 俄洛伊 Illaoi
  421: ['situational', 'physical', 'unreliable'], // 雷克塞 Rek'Sai
  427: ['none', 'low', 'unreliable'], // 艾翁 Ivern
  429: ['none', 'physical', 'unreliable'], // 卡莉丝塔 Kalista
  432: ['none', 'low', 'unreliable'], // 巴德 Bard
  497: ['situational', 'low', 'unreliable'], // 洛 Rakan
  498: ['none', 'physical', 'unreliable'], // 霞 Xayah
  516: ['primary', 'low', 'unreliable'], // 奥恩 Ornn
  517: ['none', 'magic', 'unreliable'], // 塞拉斯 Sylas
  518: ['none', 'magic', 'unreliable'], // 妮蔻 Neeko
  523: ['none', 'physical', 'unreliable'], // 厄斐琉斯 Aphelios
  526: ['primary', 'low', 'unreliable'], // 芮尔 Rell
  555: ['none', 'physical', 'unreliable'], // 派克 Pyke
  711: ['none', 'magic', 'unreliable'], // 薇古丝 Vex
  777: ['none', 'mixed', 'unreliable'], // 永恩 Yone
  799: ['situational', 'physical', 'unreliable'], // 安蓓萨 Ambessa
  800: ['none', 'magic', 'unreliable'], // 梅尔 Mel
  804: ['none', 'physical', 'none'], // 芸阿娜 Yunara
  805: ['none', 'magic', 'none'], // 洛克 Locke
  875: ['situational', 'physical', 'reliable'], // 瑟提 Sett
  876: ['none', 'magic', 'unreliable'], // 莉莉娅 Lillia
  887: ['none', 'magic', 'none'], // 格温 Gwen
  888: ['none', 'low', 'unreliable'], // 烈娜塔·戈拉斯克 Renata Glasc
  893: ['none', 'magic', 'none'], // 阿萝拉 Aurora
  895: ['none', 'physical', 'unreliable'], // 尼菈 Nilah
  897: ['primary', 'low', 'reliable'], // 奎桑提 K'Sante
  901: ['none', 'physical', 'none'], // 斯莫德 Smolder
  902: ['none', 'low', 'unreliable'], // 米利欧 Milio
  904: ['situational', 'physical', 'reliable'], // 亚恒 Zaahen
  910: ['none', 'magic', 'unreliable'], // 彗 Hwei
  950: ['none', 'physical', 'none'] // 纳亚菲利 Naafiri
}

// Champions tagged as the team's main carry (主C), by champion id.
const carries = new Set([
  // Marksmen in their usual carry lane.
  15, // 希维尔 Sivir
  18, // 崔丝塔娜 Tristana
  21, // 厄运小姐 Miss Fortune
  22, // 艾希 Ashe
  29, // 图奇 Twitch
  42, // 库奇 Corki
  51, // 凯特琳 Caitlyn
  67, // 薇恩 Vayne
  81, // 伊泽瑞尔 Ezreal
  96, // 克格莫 Kog'Maw
  110, // 韦鲁斯 Varus
  119, // 德莱文 Draven
  145, // 卡莎 Kai'Sa
  202, // 烬 Jhin
  221, // 泽丽 Zeri
  222, // 金克丝 Jinx
  236, // 卢锡安 Lucian
  360, // 莎弥拉 Samira
  429, // 卡莉丝塔 Kalista
  498, // 霞 Xayah
  523, // 厄斐琉斯 Aphelios
  804, // 芸阿娜 Yunara
  895, // 尼菈 Nilah
  901, // 斯莫德 Smolder
  // Mages the team relies on for sustained or late-game damage.
  8, // 弗拉基米尔 Vladimir
  10, // 凯尔 Kayle
  13, // 瑞兹 Ryze
  30, // 卡尔萨斯 Karthus
  34, // 艾尼维亚 Anivia
  38, // 卡萨丁 Kassadin
  61, // 奥莉安娜 Orianna
  69, // 卡西奥佩娅 Cassiopeia
  112, // 维克托 Viktor
  115, // 吉格斯 Ziggs
  136, // 奥瑞利安·索尔 Aurelion Sol
  268, // 阿兹尔 Azir
  800, // 梅尔 Mel
  // Burst mages carrying the team as its mid-lane damage.
  1, // 安妮 Annie
  45, // 维迦 Veigar
  103, // 阿狸 Ahri
  134, // 辛德拉 Syndra
  711, // 薇古丝 Vex
  910, // 彗 Hwei
  // Jungle carries.
  102, // 希瓦娜 Shyvana
  104, // 格雷福斯 Graves
  141, // 凯隐 Kayn
  203, // 千珏 Kindred
  234, // 佛耶戈 Viego
  876, // 莉莉娅 Lillia
  // Late-game melee carries.
  11, // 易 Master Yi
  23, // 泰达米尔 Tryndamere
  24, // 贾克斯 Jax
  41, // 普朗克 Gangplank
  157, // 亚索 Yasuo
  200, // 卑尔维斯 Bel'Veth
  777, // 永恩 Yone
  887 // 格温 Gwen
])

export function draftTraits(id: number) {
  const tagged = traits[id]
  if (!tagged) return null
  const [frontline, damage, control] = tagged
  return {
    frontline,
    damage: damage ?? undefined,
    control: control ?? undefined,
    carry: carries.has(id)
  }
}
