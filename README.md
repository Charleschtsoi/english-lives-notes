# English live notes

A local browser app that listens to spoken English, writes a live transcript, extracts the main points to watch, and saves everything as a `.txt` file.

## What it does

- Real-time speech-to-text with the browser Web Speech API (`en-US`)
- Editable transcript
- Live analysis: topics, main points, concerns, questions, action-like lines
- Save or copy a `.txt` file that includes the transcript plus the analysis

No account or API key is required. Recognition quality depends on Chrome or Edge (Safari support varies). Allow the microphone and run on `localhost`.

## Run

```bash
npm install
npm run dev
```

Open the printed local URL, click **Start recording**, speak English, then **Save .txt**.
