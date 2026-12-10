# Finale build plan (13 Dec, 24 hours on campus)

**Goal: a shopkeeper sends a WhatsApp voice note in their own language, and the khata updates.**

WhatsApp text entries already work (`src/whatsapp.js`, `docs/whatsapp-setup.md`). The finale adds the voice note and makes it demo-proof.

## Before we arrive
- **WhatsApp setup done:** Meta app, permanent token, webhook verified, three team phones added as recipients. See `docs/whatsapp-setup.md`.
- **Ask Wispr for finalist API access.** Their transcription API is invite-only. The adapter is already written (`src/asr.js`): it sends 16 kHz WAV, the shop's language plus English, and the customer names as `dictionary_context`. It only needs `WISPR_API_URL` and `WISPR_API_KEY`.
- **Pick a backup speech service** in case Wispr says no, and get a key. Any hosted Indian-language speech-to-text that takes OGG/Opus or WAV will do; it slots in as a second provider in `src/asr.js`.
- **Recordings for the bench:** 20 cards each in Hindi and Telugu, from 2–3 people, in browser mode and Flow mode (see `docs/demo-day.md`).

## The 24 hours

| Hours | Work | Done when |
|---|---|---|
| 0–1 | Check the deploy, env vars and webhook; send a text entry from each team phone | 3 phones get replies |
| 1–4 | Voice notes: `downloadMedia` → `asr.transcribe` → engine. Convert OGG to WAV where the provider needs it (ffmpeg locally; a WASM or provider-side decode on Vercel) | A Hindi voice note logs an entry |
| 4–6 | Read-back over WhatsApp for voice notes: always read back an amount heard from audio, answer with `haan`/`👍` | A wrong-sounding amount is asked, not saved |
| 6–8 | Save the voice note itself as the entry's **voice receipt**, so the statement link plays it | ▶ on the statement plays the WhatsApp audio |
| 8–10 | Shop setup over WhatsApp: `shop <name>`, a staff number joining an owner's ledger (`join <code>`) | Two phones write to one khata |
| 10–14 | Bench the voice-note path: forward 30 recorded notes, add results to `bench/report.md` | Numbers per language for the deck |
| 14–18 | Polish: replies in the shop's language with an English line; the `ledger` and `today` commands | |
| 18–22 | Rehearse the demo 5 times on stage Wi-Fi and the hotspot; record a backup video | |
| 22–24 | Buffer, sleep, final pitch run | |

## Demo script (90 seconds)
1. **Dispute.** "I never took that." Tap ▶ on Ramesh's entry, and his udhaar plays back in the shopkeeper's own voice.
2. **Speak.** One entry in Hindi in the app (Wispr Flow or browser speech). The receipt slip stamps *Saved*, and the WhatsApp confirmation opens.
3. **WhatsApp.** Send a Telugu voice note from a phone. Show the reply and the updated ledger on the projector.
4. **Safety.** Say `ramesh 100`. It reads it back and asks before saving.
5. **Close.** 10 languages, 0 wrong entries saved in the bench, free for shopkeepers.

## Risks
| Risk | Fallback |
|---|---|
| Wispr API access not granted | Backup speech service; or show voice notes as "coming", and demo text on WhatsApp plus Flow in the app |
| Stage Wi-Fi blocks WhatsApp or Vercel | Own hotspot; `?demo` guided demo runs from the cached app |
| Temporary Meta token expires mid-day | Use the permanent system-user token |
| Voice-note decoding on Vercel (no ffmpeg) | Use a provider that accepts OGG/Opus directly, or decode in the browser before upload |
