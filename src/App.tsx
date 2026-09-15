import { useEffect, useMemo, useRef, useState } from 'react'
import { analyzeNotes, formatNotesTxt } from './lib/analyze'
import { downloadTextFile, getSpeechRecognition, isSpeechSupported } from './lib/speech'

type Status = 'idle' | 'listening' | 'paused' | 'unsupported' | 'error'

function stampFilename(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `english-notes-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.txt`
}

export default function App() {
  const supported = useMemo(() => isSpeechSupported(), [])
  const [status, setStatus] = useState<Status>(supported ? 'idle' : 'unsupported')
  const [finalText, setFinalText] = useState('')
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const [startedAt, setStartedAt] = useState<Date | undefined>()
  const recRef = useRef<SpeechRecognition | null>(null)
  const stopRequested = useRef(false)
  const finalRef = useRef('')

  useEffect(() => {
    finalRef.current = finalText
  }, [finalText])

  const transcript = [finalText, interim].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
  const analysis = useMemo(() => analyzeNotes(transcript), [transcript])

  function startRecognition() {
    const rec = getSpeechRecognition()
    if (!rec) {
      setStatus('unsupported')
      return
    }

    rec.onresult = (event) => {
      let nextFinal = finalRef.current
      let nextInterim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0]?.transcript ?? ''
        if (event.results[i].isFinal) {
          nextFinal = `${nextFinal} ${piece}`.replace(/\s+/g, ' ').trim()
        } else {
          nextInterim += piece
        }
      }
      finalRef.current = nextFinal
      setFinalText(nextFinal)
      setInterim(nextInterim.trim())
    }

    rec.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return
      setError(event.error === 'not-allowed' ? 'Microphone permission was blocked.' : event.error)
      setStatus('error')
    }

    rec.onend = () => {
      if (stopRequested.current) {
        setStatus('paused')
        setInterim('')
        return
      }
      try {
        rec.start()
        setStatus('listening')
      } catch {
        setStatus('paused')
      }
    }

    recRef.current = rec
    stopRequested.current = false
    setError('')
    setStartedAt((prev) => prev ?? new Date())
    rec.start()
    setStatus('listening')
  }

  function stopRecognition() {
    stopRequested.current = true
    recRef.current?.stop()
    setInterim('')
    setStatus('paused')
  }

  function toggleListening() {
    if (status === 'listening') stopRecognition()
    else startRecognition()
  }

  function saveTxt() {
    const body = formatNotesTxt(transcript, analysis, { startedAt, lang: 'en-US' })
    downloadTextFile(stampFilename(new Date()), body)
  }

  async function copyTxt() {
    const body = formatNotesTxt(transcript, analysis, { startedAt, lang: 'en-US' })
    await navigator.clipboard.writeText(body)
  }

  function resetSession() {
    stopRequested.current = true
    recRef.current?.abort()
    recRef.current = null
    finalRef.current = ''
    setFinalText('')
    setInterim('')
    setStartedAt(undefined)
    setError('')
    setStatus(supported ? 'idle' : 'unsupported')
  }

  return (
    <div className="app">
      <header className="top">
        <div>
          <p className="eyebrow">Live English notes</p>
          <h1>Speak, capture the transcript, keep the points that matter.</h1>
        </div>
        <div className="status-pill" data-state={status}>
          {status === 'listening' ? 'Listening' : status === 'unsupported' ? 'Speech not supported' : status === 'error' ? 'Error' : status === 'paused' ? 'Paused' : 'Ready'}
        </div>
      </header>

      {status === 'unsupported' && (
        <p className="banner">
          This browser does not expose live speech recognition. Use Chrome or Edge on desktop, allow the microphone, and stay on HTTPS or localhost.
        </p>
      )}
      {error && <p className="banner warn">{error}</p>}

      <div className="controls">
        <button type="button" className="primary" onClick={toggleListening} disabled={!supported}>
          {status === 'listening' ? 'Stop' : 'Start recording'}
        </button>
        <button type="button" onClick={saveTxt} disabled={!transcript}>
          Save .txt
        </button>
        <button type="button" onClick={() => void copyTxt()} disabled={!transcript}>
          Copy notes
        </button>
        <button type="button" className="ghost" onClick={resetSession}>
          New session
        </button>
      </div>

      <main className="grid">
        <section className="card">
          <div className="card-head">
            <h2>Transcript</h2>
            <span>{transcript ? `${transcript.split(/\s+/).length} words` : 'waiting'}</span>
          </div>
          <textarea
            value={`${finalText}${interim ? (finalText ? ' ' : '') + interim : ''}`}
            onChange={(e) => {
              setInterim('')
              setFinalText(e.target.value)
              finalRef.current = e.target.value
            }}
            placeholder="Press Start recording and speak in English. You can also type or edit here."
            rows={16}
          />
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Points to concern</h2>
            <span>updates while you talk</span>
          </div>
          <AnalysisPanel analysis={analysis} empty={!transcript} />
        </section>
      </main>
    </div>
  )
}

function AnalysisPanel({
  analysis,
  empty,
}: {
  analysis: ReturnType<typeof analyzeNotes>
  empty: boolean
}) {
  if (empty) {
    return <p className="muted">Key topics, concerns, questions, and action-like lines will appear here as English is captured.</p>
  }

  return (
    <div className="analysis">
      <Block title="Topics" items={analysis.topics} />
      <Block title="Main points" items={analysis.keyPoints} />
      <Block title="Concerns / watch-outs" items={analysis.concerns} />
      <Block title="Questions" items={analysis.questions} />
      <Block title="Action-like lines" items={analysis.actions} />
    </div>
  )
}

function Block({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="block">
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p className="muted">None yet</p>
      ) : (
        <ol>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      )}
    </div>
  )
}
