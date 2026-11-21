// Labels spell origins every which way ("ETHIOPIA GUJI", "Ethiopia (Yirgacheffe)", "衣索比亞",
// "colombia | huila"); filters and groups need one name per country, and one name per roast type.
import { normalize } from './search'

// Coffee-growing countries: English name first, then other spellings seen on bags
// (Spanish/Portuguese, Traditional and Simplified Chinese, Japanese)
const COUNTRIES: string[][] = [
  ['Ethiopia', 'etiopia', 'ethiopie', 'äthiopien', '衣索比亞', '衣索匹亞', '埃塞俄比亚', '埃塞俄比亞', 'エチオピア'],
  ['Kenya', 'kenia', '肯亞', '肯尼亚', 'ケニア'],
  ['Colombia', 'kolumbien', 'colombie', '哥倫比亞', '哥伦比亚', 'コロンビア'],
  ['Brazil', 'brasil', 'brasilien', 'bresil', '巴西', 'ブラジル'],
  ['Costa Rica', '哥斯大黎加', '哥斯达黎加', 'コスタリカ'],
  ['Panama', '巴拿馬', '巴拿马', 'パナマ'],
  ['Guatemala', '瓜地馬拉', '危地马拉', '瓜地马拉', 'グアテマラ'],
  ['El Salvador', 'salvador', '薩爾瓦多', '萨尔瓦多', 'エルサルバドル'],
  ['Honduras', '宏都拉斯', '洪都拉斯', 'ホンジュラス'],
  ['Nicaragua', '尼加拉瓜', 'ニカラグア'],
  ['Mexico', 'méxico', '墨西哥', 'メキシコ'],
  ['Peru', 'perú', '秘魯', '秘鲁', 'ペルー'],
  ['Bolivia', '玻利維亞', '玻利维亚', 'ボリビア'],
  ['Ecuador', '厄瓜多', '厄瓜多尔', 'エクアドル'],
  ['Rwanda', 'ruanda', '盧安達', '卢旺达', 'ルワンダ'],
  ['Burundi', '蒲隆地', '布隆迪', 'ブルンジ'],
  ['Uganda', '烏干達', '乌干达', 'ウガンダ'],
  ['Tanzania', '坦尚尼亞', '坦桑尼亚', 'タンザニア'],
  ['Democratic Republic of the Congo', 'dr congo', 'drc', 'congo', '剛果', '刚果', 'コンゴ'],
  ['Malawi', '馬拉威', '马拉维'],
  ['Zambia', '尚比亞', '赞比亚'],
  ['Yemen', '葉門', '也门', 'イエメン'],
  ['Indonesia', '印尼', '印度尼西亚', 'インドネシア', 'sumatra', 'java', 'sulawesi', 'bali', 'flores'],
  ['Papua New Guinea', 'png', '巴布亞紐幾內亞', '巴布亚新几内亚'],
  ['India', '印度', 'インド'],
  ['China', 'yunnan', '雲南', '云南', '中國', '中国'],
  ['Taiwan', '台灣', '臺灣', '台湾', 'alishan', '阿里山'],
  ['Thailand', '泰國', '泰国', 'タイ'],
  ['Vietnam', 'viet nam', '越南', 'ベトナム'],
  ['Myanmar', 'burma', '緬甸', '缅甸'],
  ['Laos', '寮國', '老挝'],
  ['Philippines', '菲律賓', '菲律宾'],
  ['Jamaica', 'blue mountain', '牙買加', '牙买加', 'ジャマイカ'],
  ['Haiti', '海地'],
  ['Dominican Republic', '多明尼加', '多米尼加'],
  ['Cuba', '古巴'],
  ['Puerto Rico', '波多黎各'],
  ['Hawaii', 'kona', '夏威夷', 'ハワイ'],
  ['Australia', '澳洲', '澳大利亚'],
]

const SCRIPT = /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u

// Longest spelling first, so "Papua New Guinea" wins over "Guinea", "Costa Rica" over "Rica"
const SPELLINGS: [string, string][] = COUNTRIES.flatMap((names) => names.map((n): [string, string] => [normalize(n), names[0]])).sort(
  (a, b) => b[0].length - a[0].length,
)

function contains(text: string, spelling: string): boolean {
  // CJK has no word breaks; Latin names must be whole words ("perugia" is not Peru)
  if (SCRIPT.test(spelling)) return text.includes(spelling)
  const i = text.indexOf(spelling)
  if (i < 0) return false
  const before = text[i - 1]
  const after = text[i + spelling.length]
  const letter = /[\p{L}\p{N}]/u
  return (!before || !letter.test(before)) && (!after || !letter.test(after))
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase())

/** One name per country: "ETHIOPIA GUJI" → "Ethiopia", "衣索比亞" → "Ethiopia"; unknown origins keep their first part. */
export function countryOf(origin: string | null | undefined): string | null {
  if (!origin?.trim()) return null
  const text = normalize(origin)
  // The country usually comes first; check the first part before the whole string ("Kenya - Nyeri")
  const first = text.split(/[,/|–()-]/)[0].trim()
  for (const part of [first, text]) {
    for (const [spelling, name] of SPELLINGS) if (contains(part, spelling)) return name
  }
  const raw = origin.split(/[,/|–()-]/)[0].trim()
  return raw ? (SCRIPT.test(raw) ? raw : titleCase(raw)) : null
}

/** Roast type for grouping and filters: "FOR FILTER" / "Filter Coffee" → "Filter", "淺烘焙" → "Light". */
export function roastTypeOf(level: string | null | undefined): string | null {
  if (!level?.trim()) return null
  const t = normalize(level)
  if (/omni|全能|萬用|万用/.test(t)) return 'Omni'
  if (/espresso|義式|意式|濃縮|浓缩|エスプレッソ/.test(t)) return 'Espresso'
  if (/filter|pour|手沖|手冲|濾|滤|ドリップ/.test(t)) return 'Filter'
  if (/medium[\s-]*light|light[\s-]*medium|中淺|中浅/.test(t)) return 'Medium-light'
  if (/medium[\s-]*dark|中深/.test(t)) return 'Medium-dark'
  if (/light|淺|浅/.test(t)) return 'Light'
  if (/dark|深/.test(t)) return 'Dark'
  if (/medium|中/.test(t)) return 'Medium'
  return SCRIPT.test(level) ? level.trim() : titleCase(level.trim())
}
