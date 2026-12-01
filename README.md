# SachCheck

Check a forwarded message, screenshot, voice note or video against **trusted sources** and get the answer in
English, Hindi, Marathi, Tamil, Telugu or Kannada, in Simple or Detailed form, with read-aloud.

## Set up (first time)

```bash
cd engine && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
brew install tesseract          # OCR for screenshots
# Indic OCR language packs (tessdata_fast) into engine/models/tessdata:
mkdir -p models/tessdata && for l in eng hin mar tam tel kan osd; do
  curl -sSL -o models/tessdata/$l.traineddata https://github.com/tesseract-ocr/tessdata_fast/raw/main/$l.traineddata; done
cd ../web && npm install
```
Create `.env` in the project root with `TAVILY_API_KEY=…` and `SARVAM_API_KEY=…`. The sentence-embedding model
(`paraphrase-multilingual-MiniLM-L12-v2`) downloads on first start. The dataset index in `engine/data/` is committed.

## Run it

```bash
cd engine && .venv/bin/python -m uvicorn sachcheck.app:app --port 8010     # engine
cd web && npm run dev -- -p 3001                                         # website → http://localhost:3001
```

Keys live in `.env` (git-ignored): `TAVILY_API_KEY` (web checking, required), `SARVAM_API_KEY` (voice notes and
read-aloud), optional `OLLAMA_MODEL` (local LLM, default `llama3.2:1b`). No models are downloaded.

## How a check works

1. **Read**: text as typed; screenshots via Tesseract OCR; voice notes / video via Sarvam speech-to-text.
2. **Detect & translate**: script detection, then translation to English (the translator also tells Hindi from Marathi).
3. **Two-way compare**: the message as written *and* in English are both embedded and compared with the Hindi/Tamil
   fact-check dataset (optional signal) and with every web source.
4. **Check trusted sources**: Tavily searches only trusted domains (Indian fact-checkers, major news, PIB/RBI/ISRO/WHO…)
   and returns an answer grounded in those sources.
5. **Verdict, conservatively** (`engine/sachcheck/verify.py`): the verdict is read from that sourced answer with fixed
   rules (leading "No"/"Yes", hoax/false/misleading wording); the local Ollama model only classifies the answer text
   when the wording is unclear. It is cross-checked against fact-check headlines among the sources (and a strong
   dataset match). If sources disagree, or none is actually about the claim → **"Not confirmed"**. Nothing is guessed.
6. **Answer** in the chosen language: Simple (one-line verdict, one short reason, how many sources, what to do) or
   Detailed (the sourced explanation, the claim checked, translated source titles). Read-aloud uses Sarvam Bulbul v3.

## Browser extension (Chrome)
`extension/` checks things on **any website** using the same engine (it must be running).

**Install:** `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick the `extension/` folder.
Pin the orange icon in the toolbar.

**Use it:**
- **Select text** anywhere: a small **Check** button appears next to it. Or right-click → *Check “…” with SachCheck*.
- **Toolbar icon → Select text** (`Alt+Shift+S`): highlight words and the check starts.
- **Toolbar icon → Select area** (`Alt+Shift+A`): drag a box over part of the page (a post, an image, a screenshot),
  adjust it with the handles, press **Check this area** (or Enter). It is captured as an image and read with OCR.
- Right-click an **image** → *Check this image with SachCheck*.

While it checks, a small orb in the bottom-right corner shows progress. Click it for the steps and then the answer:
verdict, reason, sources, Simple/Detailed, answer language and read-aloud, plus **Open full result** on the website.
The language is detected automatically. By default the answer comes in the same language as the text, and the panel
switches to that language too. Change the default in the toolbar popup. The extension's text is translated by the
same `build_ui_strings.py` (it writes `extension/strings.js`).

## Deploy the website (Vercel)
`scripts/make_vercel_folder.sh [ENGINE_URL]` writes `deploy/sachcheck-website/`. Drag that folder onto
https://vercel.com/drop (signed in) and Vercel builds it (Netlify works the same way). The engine must be reachable from the internet (e.g. `ngrok http 8010`);
pass its address to the script, or open the deployed site once with `?engine=https://…`. The engine accepts
`*.vercel.app` origins; add a custom domain to `ALLOWED_ORIGINS` in `.env`.

## Page translation
The top language picker translates the whole site. UI strings live in `web/src/lib/ui-strings.json`, built by
`engine/scripts/build_ui_strings.py` (collects every `t("...")` string, machine-translates, applies hand fixes in
`OVERRIDES`). Re-run it after adding UI text.

## Data
From the team repo `FactChecker-NLP`, only the Indian-language part of X-Fact is used (1,127 Hindi from Aaj Tak,
1,462 Tamil from YouTurn). Everything else (other languages, LIAR, FEVER) is excluded. Kazemi tipline pairs were used
to tune the two-way blend (80% English path + 20% as-written).

## Test media
`samples/`: a WhatsApp-style Hindi screenshot, a Hindi news bulletin (wav) and the same bulletin as a video.

## Known limits
- Translation uses Google's free web endpoint (needs internet). UI translations are machine-made with hand fixes for
  key phrases; a native-speaker review is still recommended.
- Very new claims may not be covered by trusted sources yet → "Not confirmed".
- A voice note or video with several claims is checked as one message.
