# Kirana Khata · बोलकर खाता

[![CI](https://github.com/RuthiKode/kirana-khata/actions/workflows/ci.yml/badge.svg)](https://github.com/RuthiKode/kirana-khata/actions/workflows/ci.yml)

**A voice-first udhaar (credit) ledger for India's kirana shopkeepers.**

A shopkeeper taps one button and says *"Ramesh ne 200 udhaar liye"*. The app records the credit, reads the new balance back in their language, and can send the customer a polite WhatsApp or SMS reminder. They don't need to type, use English or fill in a form.

Works in **10 languages**: English, Hindi, Telugu, Marathi, Tamil, Bengali, Kannada, Malayalam, Gujarati and Punjabi. English is the default; pick another and every label shows English and that language together.

Built for **India Runs on Voice**, the Scaler × Wispr Flow hackathon, in the *Livelihoods and small business* theme.

**Demo video:** https://youtu.be/aYaDDDGqM0k (2½ min).

**Live demo:** https://kirana-khata-eta.vercel.app. Open it in Chrome or Edge and allow the microphone. Each browser gets its own private demo ledger.

**Stage link:** https://kirana-khata-eta.vercel.app/?demo skips the welcome and plays the guided demo, no microphone needed.

![Kirana Khata main screen: language chips, a large mic button, example sentences, today's totals and the customer list](docs/screenshot.png)

## Try it in 60 seconds

1. Open https://kirana-khata-eta.vercel.app in Chrome or Edge, tap the orange mic and allow the microphone.
2. With **हिंदी** selected, say **"Ramesh ne 200 udhaar liye"**. Ramesh's balance goes up and the reply is read aloud. Tap **▶ Voice receipt** to hear your own sentence played back, or **📩 Send customer a WhatsApp** to see the confirmation Ramesh would get.
3. Say **"Anil ne 100 udhaar liye"**. The app asks *which Anil?* Answer **"Sharma"**.
4. Tap **తెలుగు** and say **"రమేష్ బాకీ ఎంత?"** (Ramesh baaki entha?). The answer comes back in Telugu.
5. Say **"Lakshmi ko yaad dilao"** in Hindi, then tap **WhatsApp** to see the reminder message.

No mic, or a noisy room? Tap **▶ Guided demo** in the header: it plays the whole flow (a spoken entry, "which Anil?", a large-amount confirmation, Telugu, a reminder) through the real pipeline.

No mic? Tap any "Try saying" chip, or type (or dictate with Wispr Flow) into the box under the mic. All go through the same safety checks as speech.

The pitch deck is in [docs/pitch-deck.pdf](docs/pitch-deck.pdf).

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000** in **Chrome or Edge** and allow the microphone.

You don't need any keys or a `.env` file. Without Docker, run `node server.js` with Node 20 or newer. There are no dependencies to install.

> Speech recognition uses the browser's Web Speech API, which works in Chrome and Edge on `localhost` or over HTTPS. In other browsers, type the sentence into the box under the mic instead.

## What you can say

Also: several entries at once ("Ramesh 100 udhaar, Sunita 200 udhaar"), "send Ramesh his bill", "help", and "Ramesh ko 200 mat likho" (nothing is written). Money the shop hands over ("Ramesh ko 200 diye") is udhaar and is read back. Any old entry can be changed or cancelled by tapping it in the customer's khata; the original stays in history.


| Language | Say | What happens |
|---|---|---|
| Hindi / Hinglish | `Ramesh ne 200 udhaar liye` | Adds ₹200 credit to Ramesh and speaks the new balance |
| Hindi | `सुनीता ने 500 दिए` | Records a ₹500 payment from Sunita |
| Telugu | `రమేష్ 200 అప్పు తీసుకున్నాడు` | Adds credit and replies in Telugu |
| Telugu | `రమేష్ బాకీ ఎంత?` | Speaks Ramesh's balance |
| Hindi | `Is hafte kisse paisa lena hai?` | Lists the 3 biggest dues |
| Hindi | `Lakshmi ko yaad dilao` | Prepares a WhatsApp or SMS reminder in the shopkeeper's language |
| Hindi | `Aaj ka hisaab` | Speaks today's credit, collections and total due |
| Hindi | `Wapas karo` | Undoes the last entry |
| Hindi / Telugu / English | `Ramesh ki limit 5000 karo`, `రమేష్ లిమిట్ 5000`, `Set Ramesh limit to 5000` | Sets Ramesh's credit limit |
| Marathi, Tamil, Bengali, English | see the "Try saying" chips in the app | |

Amounts work as digits or number words, for example `200`, `do sau`, `rendu vandalu`, `இருநூறு` or `two hundred`.

### Trust: voice receipts and customer confirmations
The biggest pain with udhaar is the argument later: "I never took that."

- **Voice receipt.** While the browser recognises the sentence, the app also records it (MediaRecorder, a few KB of Opus audio). The clip is saved with the entry, and a ▶ button in *Recent entries* plays it back.
- **Customer confirmation.** After each entry, one tap opens WhatsApp with a message in the shopkeeper's language, for example "नमस्ते रमेश जी, आपके खाते में ₹200 उधार लिखा गया। कुल बाकी ₹650।" Every confirmation and reminder ends with "📒 Kirana Khata".
- **Undo removes both.** "Wapas karo" deletes the entry and its recording.
- When you answer a follow-up question ("Sharma", "haan"), the receipt is still the original sentence that named the customer and amount.
- Typed entries and example chips have no recording. Phones that can't share the mic between recognition and recording simply skip the receipt.

### Built for a real shop
- **First run in the shopkeeper's language.** A welcome screen, six large language cards (each with a sample sentence) and a three-card tour. After that, every label, button and reply is in that language.
- **Designed as a khata, not a dashboard.** Cream ruled paper, a red margin rule, money in two columns (udhaar red, jama green) and a double rule under the total, the way a shopkeeper closes a page. Every reply prints as a receipt slip stamped *Saved* or *Your answer needed*. On a phone: tabs and one Speak button; listening keeps going through short pauses until 2.5 s of silence or *Done*. On a laptop: a voice desk beside the customer ledger and the day book. Tap any customer for their khata: balance, limit, every entry with voice receipts, and actions. *Type instead* opens a three-field entry form for when speaking is not possible.
- **Monthly collection.** Udhaar is due on the first collection day after it is given (the 10th unless you change it), and home lists who owes, how much and by when.
- **Send the bills.** One sentence and one yes prepares a bill for everyone who owes and has a number: history, due date, UPI ID and a Pay Now link. With a WhatsApp Business template they are sent for you; without it, one tap each.
- **Optional credit limit per customer.** There is no preset limit; you can give any customer one by voice or from their card. If a new udhaar would take someone past their limit, the app asks for a spoken yes first. Each customer card has a bar showing how much of the limit is used.
- **Private ledger per visitor.** Each browser gets its own khata, so judges and shopkeepers trying the live demo never see or wipe each other's entries.
- **The customer can answer.** On their statement they can mark an entry *right* or *wrong*. It is a note from whoever holds the link, not identity verification, and it never changes money.
- **Private links.** The statement link is an encrypted token for one customer; it does not reveal the ledger id.
- **Statement page for the customer.** Every WhatsApp confirmation and reminder carries a link to `/statement`: all entries with a running balance, a ▶ for each voice receipt, and Print / Save as PDF. No app or login needed on the customer's side.
- **Overdue badge.** Customers whose oldest unpaid credit is 15+ days old show ⏰ 15d (red at 30+). Payments settle the oldest credit first.
- **Install as an app.** It is a PWA: *Install app* puts it on the phone's home screen, and it opens with no signal.
- **Works offline.** Entries typed while offline are kept on the phone and added when the connection returns. The last khata seen stays readable.
- **Survives a server reset.** The browser keeps a copy of its own ledger and hands it back if the server lost it.
- **Export.** *Download CSV* in the footer opens in Excel (UTF-8 with BOM) with every entry and each customer's balance and days overdue.

### When things go wrong
- **Two customers with the same name.** *"Anil ne 100 udhaar liye"* gets the reply "कौन से अनिल? अनिल कुमार या अनिल शर्मा?" Answer by voice or tap a name.
- **Large amounts and limits.** Anything over ₹10,000, or any udhaar that would take a customer past their credit limit, needs a spoken *haan / avunu / yes* before it is saved. When both apply, you are asked once.
- **A new name.** *"Ravi ne 250 udhaar liye"* gets the reply "Ravi नया ग्राहक है। जोड़ दूँ?"
- **Goods, quantities, settling up.** *"Ramesh ko 500 ka saman diya"* is read back as udhaar. In *"2 kilo chawal 120 rupaye"* only ₹120 is money, and the entry is read back. *"Poora paisa de diya"* offers exactly the balance due.
- **Fixing mistakes.** *"Nahi, 500 nahi, 350 tha"* and *"Galti se Ramesh bola, Suresh pe daalo"* replace the last entry after a yes; the original stays in the history. The same amount for the same customer within 30 seconds is asked about.
- **Purchase with part cash.** *"Ramesh ko 500 ka samaan diya, usne 200 cash diye, baaki udhaar"* shows the sum and adds ₹300 after a yes.
- **Phone numbers and new customers by voice.** *"Ramesh ka number 9876543210 hai"*, *"Naya grahak Raju jodo"*.
- **It says why it asked.** Under each question: the guesses disagreed, the name was a near match, over the limit, and so on.
- **Retries are safe.** Each command has an ID, so a lost reply or an offline queue doesn't write twice on the same server. Follow-up questions are signed and expire after 2 minutes, so any server instance can take the answer. Set `PENDING_SECRET` on a public deployment. On serverless hosting, the ledger and retry IDs are still per instance.
- **Shop Mode** keeps listening between entries until you say *"bas karo"* or a minute passes in silence.
- **Speech it can't understand.** Nothing is saved. The app shows what it heard and asks the shopkeeper to say it again.
- **No voice for a language on the device.** The reply is shown in large text instead.

## Languages

Each language is one file, `public/lang/<code>.json`: UI labels, spoken replies (templates like `"{name}, {amount} उधार लिखा।"`), the words used to understand speech (in any script), number words, examples and the tour. `src/langs.js` registers it. `npm test` checks that every pack has every label and reply, that every example sentence is understood, and that amounts parse. See [docs/language-architecture.md](docs/language-architecture.md).

- **Code-mixed speech** works because words from all packs are active together: "Ramesh ki 200 credit lo raayi", "Sunita ne 500 pay kiya".
- **Safety:** the browser's top 3 speech guesses are all read. If no udhaar/payment word was heard, the name was only a near match, or the guesses disagree on the amount, the app reads the entry back ("Ramesh, ₹200 udhaar. Add it?") before saving.
- Kannada, Malayalam, Gujarati, Punjabi, Marathi, Tamil and Bengali text was drafted without a native-speaker review yet (`meta.nativeReviewed: false` in each pack).

## Wispr Flow and the voice pipeline

Every spoken sentence goes through one pipeline on the server, whichever way it was heard:

1. **Hearing.** The browser's speech service gives its top 3 guesses. When the server has Wispr Flow configured (`WISPR_API_URL`, `WISPR_API_KEY`), the phone also records the same speech as 16 kHz WAV and the server sends it to Wispr with the shop's language plus English and **the shop's customer names as Wispr's dictionary**, so "Lakshmi" and "Abdul" come out right. Wispr's text leads and the browser's guesses become backups. Wispr also hears sentences the browser missed entirely. If Wispr fails or is slow, the browser's text is used and the shopkeeper never notices.
2. **Cleanup**, the way a dictation tool tidies speech: fillers ("umm", "arre", "matlab") are dropped, self-corrections are honoured ("200 nahi 250" is 250, "300 sorry 350" is 350, Telugu "200 కాదు 300" is 300), and spoken shorthand is expanded ("2k", "1.5 lakh"). A sentence that still contains "nahi"/"no" ("Ramesh ne 200 nahi diye") is read back instead of saved. Filler and correction words live in each language pack.
3. **Understanding** with the language packs, then read-back when unsure, as before.

Wispr's API is invite-only today, so the live demo runs on browser speech; the pipeline switches to Wispr with two settings. `test/voice.test.js` checks the Wispr path with a stand-in for Wispr's API: what we send, using its text, falling back on errors. The voice test recorder (`/bench.html`) also has a Wispr Flow keyboard mode, to compare Flow's dictation with browser speech.

## WhatsApp

A shopkeeper can message the shop's WhatsApp number instead of opening the app: `Ramesh ne 200 udhaar liye` gets the same reply the app would speak, plus a link to Ramesh's statement. Each phone number has its own private ledger and language (`lang te`), `haan` answers a read-back, and `ledger` lists who owes the most. Voice notes are transcribed when a speech service is configured, otherwise the bot asks for text. Setup (Meta developer app, test number, webhook): [docs/whatsapp-setup.md](docs/whatsapp-setup.md).

## How accurate is it?

`npm run bench` runs labelled sentences through the real engine and writes [bench/report.md](bench/report.md). For each language it reports intent, amount, customer and all-correct rates. It also counts **wrong entries saved**: times the app wrote a wrong udhaar, payment or limit without asking. A miss that only asks again is safe; a wrong entry is not.

- `bench/data/synthetic.jsonl` and `bench/data/multilingual.jsonl` hold 112 typed transcripts in ten languages, including code-mixed, slang and hard cases. These are not recordings.
- For real numbers, open **/bench.html** (live: https://kirana-khata-eta.vercel.app/bench.html) in Chrome or Edge. It shows a situation card ("Ramesh · ₹200 · took on credit"); the speaker says it in their own words, and the page keeps what the browser heard together with the expected answer. Download the `.jsonl` file, put it in `bench/data/`, and run `npm run bench`. Only text is saved, never audio.
- `npm run bench -- --ai` also scores the optional AI fallback when `ANTHROPIC_API_KEY` is set.

## How it works

```
mic ──► Web Speech API (browser, hi-IN / te-IN / mr-IN / ta-IN / bn-IN / en-IN)
          │ transcript in any script
          ▼
     POST /api/command ──► transliterate Indic scripts to Latin (src/translit.js)
                             ├─ amount from digits or number words (src/numbers.js)
                             ├─ intent + customer name rules (src/parser.js)
                             ├─ optional AI fallback if a key is set (src/llm.js)
                             └─ ledger update + reply in the same language (src/engine.js)
          ▼
   reply card + speechSynthesis reads it aloud
   + voice receipt saved (MediaRecorder clip → data/audio/) + WhatsApp confirmation link
```

- **No keys needed.** Speech recognition goes through the browser's built-in speech service. Chrome sends audio to Google's speech servers and Edge to Microsoft's, so it needs internet but no key. Understanding is done by rules in `src/` on our own server.
- **Names match across scripts.** "Ramesh", "रमेश" and "రమేష్" reduce to the same consonant outline, so a customer is found whichever script the recogniser returns.
- **Optional AI fallback.** Set `ANTHROPIC_API_KEY` to send sentences the rules couldn't parse to Claude. Without it, the app runs on its rules alone.
- **Storage.** Data is kept in a JSON file at `data/khata.json`, with voice receipts in `data/audio/`. The ledger file is created from `data/seed.json` on first run. **Reset demo data** in the footer restores the seed.

## Project layout

```
server.js          HTTP server + JSON API (Node built-ins only)
src/translit.js    Indic script → Latin, normalisation, name outlines
src/numbers.js     Spoken numbers
src/parser.js      Intents, keywords, name matching, yes/no
src/engine.js      Conversation steps and ledger actions
src/replies.js     Spoken replies from the language packs
src/safety.js      When to ask before saving
src/lexicon.js     Word lists built from the language packs
src/links.js       Encrypted statement links
src/store.js       JSON-file ledger + voice receipt clips
src/llm.js         Optional Claude fallback
public/            Frontend (mic, reply card, customers, history)
src/statement.js   Customer statement page
src/whatsapp.js    WhatsApp webhook: per-number ledgers, read-back over chat
src/asr.js         Optional server speech-to-text (Wispr Flow API) for voice notes
public/sw.js       Service worker (offline app shell)
test/              node:test suite: run `npm test`
```

## API

All calls take the visitor's private ledger id in an `x-space` header, or `?s=` on links. Without one, the shared default ledger is used.

| Method | Path | Body |
|---|---|---|
| GET | `/api/state` | |
| POST | `/api/command` | `{ "text": "Ramesh ne 200 udhaar liye", "lang": "hi", "pending": null, "audio": "data:audio/webm;base64,…" }` (`audio` optional: the voice receipt) |
| GET | `/api/audio?id=<entry id>` | Plays an entry's voice receipt |
| POST | `/api/statement/respond` | `{ "t", "entryId", "response": "agree" or "dispute" }` |
| GET | `/statement?t=<token>` | Customer statement page (printable) |
| GET | `/api/export.csv` | The whole khata as CSV |
| GET/POST | `/api/whatsapp` | Meta WhatsApp Cloud API webhook (verification and messages) |
| POST | `/api/restore` | Browser hands back its copy of a lost ledger (only if the server one is untouched) |
| POST | `/api/undo` | `{ "lang": "hi" }` |
| POST | `/api/entry` | `{ "id", "amount", "type" }` or `{ "id", "cancel": true }` |
| POST | `/api/reset` | |

## Limits of this prototype
- The language is picked with one tap. The browser recogniser doesn't detect it automatically yet.
- Each browser holds one shop's ledger, with no login. A shop PIN and multi-device sync are the next step.
- Reminders open WhatsApp or SMS with the message filled in. The shopkeeper presses send.

## Server speech to text (optional)

Set `GROQ_API_KEY` to transcribe with Groq Whisper (`GROQ_STT_MODEL`, default `whisper-large-v3`). Phones, and browsers without speech recognition, then record and send the audio to the server; without a key they use the browser's recognition. With `SARVAM_API_KEY` also set, Indian languages go to Sarvam (`saaras:v4`) and English stays on Groq. The shopkeeper's voice goes to these third parties. Locally: copy `.env.example` to `.env` and run `node --env-file=.env server.js`.
