# Demo day checklist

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

## 90-second pitch order
1. **The dispute:** "I never took that." Play the voice receipt.
2. **Speak an entry:** the receipt slip, then the WhatsApp confirmation.
3. **Safety:** `ramesh 100` is read back before it's saved, with the reason. Then "nahi, 100 nahi, 150 tha".
4. **Ten languages:** switch to Telugu or Kannada.
5. **WhatsApp:** an entry from a phone.
6. **Close:** trust layer, 0 wrong entries saved, free for shopkeepers.

## If something breaks
| Problem | Do this |
|---|---|
| Mic not working | `?demo` tab, or Wispr Flow mode, or tap the examples |
| No internet | Hotspot; the app shell is cached and entries queue until the connection is back |
| Vercel down | Run locally with `node server.js`, open `http://localhost:3000` |
| WhatsApp silent | Show the app; explain the WhatsApp flow on the deck slide |
