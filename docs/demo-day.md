# Demo day checklist

## English voice demo (tested 13 Dec)

Before: on a laptop in Chrome, **More → Reset demo data**, language **English (UK)**, save a UPI ID under **UPI**, allow pop-ups. Click **Start Shop Mode** once.

| Say | Shows |
|---|---|
| Add Suresh · *the 10 digits* · yes | hands-free new customer, number read back |
| Suresh took 500 rupees on credit | entry saved |
| Suresh paid 200 rupees | part payment, balance ₹300 |
| Suresh took 500 rupees on credit · no | asks before writing doubtful money |
| Open Suresh's account · close | history and balance |
| Who owes the most | top dues |
| Send the bills · yes · *click the name* | bill with due date and Pay Now |
| What is today's summary | spoken day total |
| Delete Suresh · yes | confirms, then removes |

Speak after each reply finishes. Groq's free tier allows about 20 spoken commands a minute. "Stop" ends Shop Mode; a button does too.

## Bring
- **Your own phone hotspot.** Don't depend on the venue Wi-Fi.
- **A wired or USB headset mic.** The browser's speech recognition and Wispr Flow both do far better in a noisy hall with a headset.
- **A laptop with Chrome**, signed in, the mic allowed for the site.
- **An Android phone with Chrome**, plus WhatsApp on a phone added as a test recipient (`docs/whatsapp-setup.md`).
- **Chargers.**

## Tabs to open before going on stage
1. **The stage link:** `https://kirana-khata-eta.vercel.app/?demo`. It skips the welcome, resets to a fresh demo ledger and plays the guided demo. Use it if the mic fails.
2. **The app**, open normally, in Hindi, on the Home page.
3. **The bench report** (`bench/report.md` on GitHub), for the accuracy question.
4. **The pitch deck** (`docs/pitch-deck.pdf`).
5. **The backup video**, open in a player, paused at 0:00.

## The backup video (record it once, the day before)
1. Open `https://kirana-khata-eta.vercel.app/?demo` in Chrome, full screen (F11).
2. Press **Win + Alt + R** to start recording with the Xbox Game Bar (Win + G opens it if the shortcut does nothing).
3. Let the guided demo run to the end, about 50 seconds. Stop with **Win + Alt + R** again.
4. The video is saved in `Videos\Captures`. Trim it to the best 30 seconds and copy it to the laptop desktop and to a phone.

## Voice in a noisy hall
- **Headset mic** makes the biggest difference. If Wispr API access arrives, set `WISPR_API_URL` and `WISPR_API_KEY` in Vercel: the server then transcribes with Wispr automatically (the More page shows which one is on).
- **If speech fails twice,** tap a "Try saying" sentence, or use *Type instead*. The same pipeline runs.
- **Say names clearly and the amount as digits** ("do sau" works, but "200" is safest).

## Accuracy recordings (10 minutes per person, before the finale)
1. Open `https://kirana-khata-eta.vercel.app/bench.html` in Chrome.
2. Pick the **Language** (Hindi, then Telugu), **Where are you?**, and a speaker label like `S1`. No real names.
3. **Voice input: Browser speech.** Do the 20 cards, saying each situation in your own words. **Download .jsonl**.
4. Switch **Voice input: Wispr Flow** and do 20 cards again, dictating with Flow into the box. **Download .jsonl**.
5. Put the files in `bench/data/` and run `npm run bench`. `bench/report.md` then shows browser speech and Wispr Flow side by side, per language. Copy the numbers into the deck's accuracy slide.

## 90-second demo (from the laptop: `node server.js`)
Reset the demo data first.

1. "Digital khata and voice khata already exist. Ours asks before it writes doubtful money."
2. Speak "Ramesh ko 500 ka saman diya". It reads it back and says why. Say *haan*.
3. Say "nahi, 500 nahi, 350 tha", then *haan*. The original stays in history.
4. Dictate into the box with Wispr Flow: "Sunita 100 udhaar, Lakshmi ne 50 diye". One read-back, one *haan*, two entries.
5. Say "Ramesh ko 200 mat likho". Nothing is written.
6. Say "send Ramesh his bill". Open the **Statement**, tap **Wrong**, and show *Customer says wrong* in the app.
7. "No shopkeeper has used this yet. Please try to break it."

The spoken correction changes the **last** entry only, so keep step 3 right after step 2. Older entries are changed by tapping them in the customer's khata.

## What mentors may try
| They say or do | What happens |
|---|---|
| "help", "hello" | Example sentences |
| "aaj kitna udhaar diya", "total baaki kitna hai" | Today's summary |
| "Anil 100 udhaar" | Asks which Anil |
| "Ramesh ko 200 diye" | Read back as udhaar, never saved silently |
| "Ramesh ki entry delete karo" | Opens Ramesh's khata; tap the entry, cancel it |
| "bijli ka bill 800 bhara" | Not treated as a customer's udhaar (asks or declines) |
| "kal Ramesh 200 dega" | Known gap: reads it back as udhaar. Say *nahi* |

## Jury answers
- **Problem:** udhaar is written from memory in a paper book while the shopkeeper's hands are busy. Errors become arguments with customers.
- **Market:** about 13 million kirana stores (2021-era estimates). A 2022 survey of 198 customers found about a third regularly use store credit. Neither figure is our own TAM claim.
- **Why voice wins:** one sentence replaces find customer, tap, type, save. Reading back matters because speech gets money wrong.
- **Why not Khatabook?** It can add voice, and voice khata apps exist. Our bet is safety before writing, the customer's answer, and a history nobody can silently edit. No moat is proven yet.
- **Depth beyond APIs:** own rule engine for 10 languages, fuzzy and phonetic name matching, disagreement between speech guesses, signed follow-up questions, duplicate and limit checks, append-only corrections.
- **Accuracy?** 126 typed sentences we wrote and tuned against. Speech accuracy is not measured.
- **Shopkeepers?** None yet. The pilot is the next step: 10 to 20 shops, 4 weeks, measure daily use and first-time accuracy.
- **Business?** Free ledger; paid automation is a hypothesis. No lending today.
- **Risks:** noisy shops (read-back, typed box, Flow); wrong name or amount (ask before writing, correction trail); privacy (no login, consent or retention rules yet, needed before a pilot); hosted storage is temporary (run locally for the demo); competitors add voice (win on trust, not on voice).

## Our own score estimate
Self-assessed, not measured against other teams.

| Round 1 | Before today | Now |
|---|---|---|
| Build depth (50) | 34 | 39 |
| Live reliability (20) | 11 | 14 |
| Voice-first flow (15) | 11 | 12 |
| User fit (15) | 11 | 11 |
| **Total** | **67** | **76** |

| Round 2 (25 each) | Before today | Now |
|---|---|---|
| Problem and market | 14 | 14 |
| Edge and adoption | 12 | 13 |
| Technical depth | 17 | 19 |
| Risks | 17 | 18 |
| **Total** | **60** | **64** |

Reasons: off-script sentences that saved wrong money are fixed, and batch entry and manual changes add depth. Market and user fit cannot rise without a real shopkeeper.

## If something breaks
| Problem | Do this |
|---|---|
| Mic not working | `?demo` tab, or Wispr Flow mode, or tap the examples |
| No internet | Hotspot; the app shell is cached and entries queue until the connection is back |
| Vercel down | Run locally with `node server.js`, open `http://localhost:3000` |
| WhatsApp silent | Show the app; explain the WhatsApp flow on the deck slide |
