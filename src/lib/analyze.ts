export type NoteAnalysis = {
  topics: string[]
  keyPoints: string[]
  concerns: string[]
  questions: string[]
  actions: string[]
}

const STOPWORDS = new Set(
  `a an the and or but if then else when while of to in on at for from by with as is are was were be been being it this that those these i you he she we they me him her us them my your his our their not no so too very just about into over after before out up down off than also can could would should will may might do does did done have has had having get got go going went come came make made take took see saw know knew think thought say said like want need`.split(
    ' ',
  ),
)

const CONCERN_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'must / have to', re: /\b(must|have to|has to|need to|needs to|gotta)\b/i },
  { label: 'risk / problem', re: /\b(problem|issue|risk|worry|concern|mistake|error|fail|failing|wrong|unclear|confusing|difficult|hard)\b/i },
  { label: 'deadline / time', re: /\b(deadline|due|today|tomorrow|urgent|asap|late|on time|schedule|exam|test|quiz|homework)\b/i },
  { label: 'remember this', re: /\b(remember|don't forget|do not forget|keep in mind|pay attention|important|critical|key point|main point|especially)\b/i },
  { label: 'decision needed', re: /\b(decide|decision|choose|should we|shall we|what if|not sure|maybe we)\b/i },
]

const ACTION_RE =
  /\b(need to|needs to|have to|has to|must|should|let's|lets|remember to|don't forget to|follow up|next step|action item|please)\b/i

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+|(?<=\b(?:okay|ok|right|so)\b)\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 4)
}

function normalize(word: string): string {
  return word.toLowerCase().replace(/[^a-z0-9'-]/g, '')
}

function contentTokens(text: string): string[] {
  return text
    .split(/\s+/)
    .map(normalize)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w))
}

function topicPhrases(text: string, limit = 6): string[] {
  const words = contentTokens(text)
  const counts = new Map<string, number>()
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)

  const bigrams = new Map<string, number>()
  for (let i = 0; i < words.length - 1; i++) {
    const phrase = `${words[i]} ${words[i + 1]}`
    bigrams.set(phrase, (bigrams.get(phrase) ?? 0) + 1)
  }

  const scored: Array<[string, number]> = []
  for (const [phrase, n] of bigrams) {
    if (n >= 2) scored.push([phrase, n * 3])
  }
  for (const [word, n] of counts) {
    if (n >= 2) scored.push([word, n])
  }

  scored.sort((a, b) => b[1] - a[1])
  const seen = new Set<string>()
  const out: string[] = []
  for (const [term] of scored) {
    const key = term.toLowerCase()
    if (seen.has(key)) continue
    if ([...seen].some((s) => s.includes(key) || key.includes(s))) continue
    seen.add(key)
    out.push(term)
    if (out.length >= limit) break
  }
  return out
}

function scoreSentence(sentence: string, freq: Map<string, number>): number {
  const tokens = contentTokens(sentence)
  let score = tokens.reduce((sum, t) => sum + (freq.get(t) ?? 0), 0)
  if (sentence.includes('?')) score += 4
  for (const { re } of CONCERN_PATTERNS) {
    if (re.test(sentence)) score += 5
  }
  if (ACTION_RE.test(sentence)) score += 3
  if (/\d/.test(sentence)) score += 1
  return score / Math.max(1, Math.sqrt(tokens.length))
}

function uniqueKeepOrder(items: string[], limit: number): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of items) {
    const key = item.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
    if (out.length >= limit) break
  }
  return out
}

export function analyzeNotes(transcript: string): NoteAnalysis {
  const text = transcript.trim()
  if (!text) {
    return { topics: [], keyPoints: [], concerns: [], questions: [], actions: [] }
  }

  const sentences = splitSentences(text)
  const units = sentences.length > 0 ? sentences : [text.replace(/\s+/g, ' ').trim()]
  const freq = new Map<string, number>()
  for (const t of contentTokens(text)) freq.set(t, (freq.get(t) ?? 0) + 1)

  const ranked = [...units]
    .map((s) => ({ s, score: scoreSentence(s, freq) }))
    .sort((a, b) => b.score - a.score)

  const keyPoints = uniqueKeepOrder(
    ranked.filter((r) => r.score > 0).map((r) => r.s.replace(/\s+/g, ' ')),
    8,
  )

  const concerns = uniqueKeepOrder(
    units.filter((s) => CONCERN_PATTERNS.some(({ re }) => re.test(s))),
    8,
  )

  const questions = uniqueKeepOrder(
    units.filter((s) => s.includes('?') || /^(what|why|how|when|where|who|which)\b/i.test(s)),
    6,
  )

  const actions = uniqueKeepOrder(units.filter((s) => ACTION_RE.test(s)), 6)

  return {
    topics: topicPhrases(text),
    keyPoints,
    concerns,
    questions,
    actions,
  }
}

export function formatNotesTxt(
  transcript: string,
  analysis: NoteAnalysis,
  meta: { startedAt?: Date; lang: string },
): string {
  const lines: string[] = [
    'English live notes',
    `Language: ${meta.lang}`,
    `Saved: ${new Date().toISOString()}`,
  ]
  if (meta.startedAt) {
    lines.push(`Session started: ${meta.startedAt.toISOString()}`)
  }
  lines.push('', '=== TRANSCRIPT ===', transcript.trim() || '(empty)', '', '=== POINTS TO CONCERN ===')

  const section = (title: string, items: string[]) => {
    lines.push('', title)
    if (!items.length) lines.push('- (none yet)')
    else items.forEach((item, i) => lines.push(`${i + 1}. ${item}`))
  }

  section('Topics', analysis.topics)
  section('Main points', analysis.keyPoints)
  section('Concerns / things to watch', analysis.concerns)
  section('Questions', analysis.questions)
  section('Action-like lines', analysis.actions)

  return `${lines.join('\n')}\n`
}
