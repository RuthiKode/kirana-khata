# Language architecture

Status: Phase A built, 10 Dec 2026 (packs, ten languages, bilingual UI, N-best, read-back). Phase B (redesign) next. Goal: add any Indian language by adding **one file**, show a bilingual UI (English + the chosen language), and understand how shopkeepers actually talk (dialect, slang, code-mixing) without ever saving a wrong entry silently.

## 1. Requirements

**Functional**
- Languages now: English, Hindi, Telugu, Marathi, Tamil, Bengali. Add: Kannada, Malayalam, Gujarati, Punjabi. Later: Odia, Assamese, Urdu, Bhojpuri and others.
- English is the default. When another language is picked, every label shows English and that language together ("Amount / మొత్తం").
- Spoken replies, WhatsApp confirmations, reminders and the customer statement use the chosen language. A customer can have their own message language.
- Understanding covers regional words, slang, informal grammar and code-mixing (Telugu-English, Hindi-English and others).
- Priority is the transaction frame: intent, customer, amount, type. A tidy transcript with the wrong amount is a failure.

**Non-functional**
- **Trust:** a wrong udhaar, payment or limit must never be saved without the shopkeeper hearing it read back. This is measured: "wrong entries saved" in `npm run bench` must stay at 0.
- **Latency:** speech end to spoken reply under 1.5 s on the rules path. The AI path is allowed about 3 s and only runs when rules are unsure.
- **Cost:** runs with no API key; the AI fallback is optional.
- **Offline:** UI text and the last ledger work offline. Understanding needs the server.

**Constraints**
- Node with no dependencies and no build step. Browser speech (Web Speech API) for now. A 3-person team, and the finale is 13 Dec.

## 2. High-level design

```
 mic ─► Web Speech (locale from pack, N-best = 3) ─┐
                                                    ▼
                         POST /api/command { alts[], lang, pending }
                                                    │
        ┌───────────────────── Understanding pipeline (server) ─────────────────────┐
        │ 1 normalise   script → Latin (translit.js, all Indic blocks)              │
        │ 2 lexicon     active packs: chosen language + English + Hindi              │
        │               (code-mixing) + shop's personal lexicon                      │
        │ 3 extract     for each alternative: intent, name, amount, type             │
        │               + per-field evidence                                         │
        │ 4 resolve     pick the best frame across alternatives; confidence =        │
        │               keyword strength × name-match quality × amount found ×       │
        │               agreement across alternatives                                │
        │ 5 AI assist   only if confidence < threshold or fields conflict:           │
        │               LLM returns the same frame as JSON (customer list +          │
        │               language hint)                                               │
        │ 6 validate    customer exists? amount sane? limit? large?                  │
        │ 7 policy      high confidence → save and read back                         │
        │               medium → read back first, "Ramesh, ₹250 udhaar. Haan?"       │
        │               low → ask again, show what was heard                         │
        └──────────────────────────────────┬────────────────────────────────────────┘
                                            ▼
                reply template (pack) ─► spoken reply in the chosen language
                                       + on-screen text in that language with English underneath
```

## 3. Language packs (the unit of scaling)

One file per language: `public/lang/<code>.json`, registered by its code in `src/langs.js`. The browser loads the same file from `/lang/<code>.json`, so UI text is not duplicated in `app.js`. Each pack holds:

| Part | Contents | Used by |
|---|---|---|
| `meta` | code, native name, English name, script, speech locale (`kn-IN`), drops final "a" (true/false), TTS voice hints | translit, UI, speech |
| `ui` | Every UI string by key (`nav.customers`, `form.amount`, `toast.saved` …) | bilingual UI |
| `replies` | Templates with slots: `"{name}, {amount} ಸಾಲ ಬರೆದೆ. ಒಟ್ಟು ಬಾಕಿ {balance}."` | spoken replies, WhatsApp, statement |
| `lexicon.intents` | Words and stems per intent, in Latin after normalising, each tagged `std`, `colloquial`, `regional:<area>` or `slang` | parser |
| `lexicon.numbers` | Units, tens, hundreds, thousands, lakh, fractions ("ಎರಡೂವರೆ" = 2.5) | numbers.js |
| `lexicon.grammar` | Name suffixes (case endings), stop words, yes/no words, choose-first/second words | parser |
| `examples`, `tour` | "Try saying" sentences and onboarding cards | UI |

**English is the fallback for every key.** A missing `ui` key shows English only. A missing reply falls back to English text with the TTS turned off.

**Adding a language** means one pack file plus about 30 labelled sentences in `bench/data/<code>.jsonl`. A test (`test/packs.test.js`) checks that every pack:
- has every `ui` and `replies` key that English has
- parses 1 to 10, 100 and 1000
- has yes/no words
- passes the bench with 0 wrong entries saved

## 4. Dialect, slang and code-mixing

1. **Union lexicon.** Words from every pack are active together, so code-mixed speech works whichever language is selected. A Telugu shopkeeper who says "Ramesh ki 200 credit lo raayi" is understood through Telugu plus English entries. Per-language ranking is a later refinement, if the bench shows collisions.
2. **Variants are data, not code.** "ichcharu", "ichhindi" and "ichadu" are all `payment` entries in `te.json`, tagged with region where known. The bench finds missing ones: every miss becomes a new lexicon line plus a bench case.
3. **N-best alternatives.** The browser returns up to 3 guesses. Parse all of them and prefer the frame most of them agree on. The bench page already records these, so the gain can be measured.
4. **Personal lexicon per shop.** When the shopkeeper corrects the app, store the mapping for that shop only. Examples: "No, Abdul *Bhai*" or "Pappu means Ramesh". Names and nicknames are the most local part of speech.
5. **Ambiguous words are resolved by context, not guessed.** "hisaab" with a customer name means balance; alone it means today's summary. Words that are both a number and a verb ("do", "sat", "aru") only count next to a hundred/thousand word, as now.
6. **The AI is an assistant, not the decider.** It only runs when rules are unsure. Its frame goes through the same validation and read-back policy, so a wrong AI guess is still caught.

## 5. Bilingual UI

- `t(key)` returns `{ en, local }`. One `Label` helper renders English first and the chosen language second: stacked on large controls, "English / local" on small ones. In English mode only one line shows.
- Numbers stay in Western digits with ₹ and Indian grouping (₹1,25,000). Shopkeepers read these across all languages.
- Spoken replies are in the chosen language only. On screen, the reply appears in that language with an English line under it.
- Customer-facing text (WhatsApp, statement) uses the customer's language if set, otherwise the shop's.

## 6. Speech locales

| Language | Speech locale | Script block | Status |
|---|---|---|---|
| English | en-IN | Latin | live |
| Hindi | hi-IN | Devanagari | live |
| Marathi | mr-IN | Devanagari | live |
| Bengali | bn-IN | Bengali | live |
| Tamil | ta-IN | Tamil | live |
| Telugu | te-IN | Telugu | live |
| Kannada | kn-IN | Kannada | new |
| Malayalam | ml-IN | Malayalam | new |
| Gujarati | gu-IN | Gujarati | new |
| Punjabi | pa-IN | Gurmukhi | new |

Recognition quality and the availability of a spoken voice differ by browser and phone. These must be checked on a real Android phone per language. Where there is no voice, replies show as text, as now.

**Later:** a pluggable `asr` provider (server-side Indian-language speech model) behind the same N-best interface.

## 7. Trade-offs

| Decision | Chosen | Alternative | Why |
|---|---|---|---|
| Understanding | Rules with per-language lexicons, AI only when unsure | AI for everything | Rules are free, instant, offline-capable and testable; the AI covers the long tail |
| Pack format | JSON, templates with slots | JS functions (current) | JSON is shareable with the browser, reviewable by native speakers, and checkable by tests |
| Code-mixing | Union of chosen + English + Hindi | Detect the language per word | Simpler, and works for the common mixes |
| Safety | Confidence-gated read-back | Always confirm | Always confirming is slow for a busy shop; never confirming is unsafe |
| Bilingual UI | English first | Chosen language first | Your brief asks for English as the default. The order is one flag if shops prefer the other way |

## 8. What to revisit as it grows

- When there are over 15 languages, or packs are written by native speakers outside the team, move packs to a reviewed content repo.
- Per-language bench thresholds in CI, once there are real recordings for each language.
- A server speech model, if browser speech accuracy for a language stays below the bench target.
- Per-customer message language and per-shop personal lexicon both need a real account system (currently one ledger per browser).

## 9. Risks

- **New-language text needs native review.** I can draft the Kannada, Malayalam, Gujarati and Punjabi packs, but labels, replies and slang must be checked by a native speaker before the finale. The team should find one reviewer per language.
- **Speech quality varies by phone.** Test each new locale on a real Android phone before demoing it.
