# Kirana Khata accuracy report

Generated 2026-12-10 07:16 UTC from bench\data\synthetic.jsonl.

- **All correct**: intent, amount and customer all right. A sentence about two customers named Anil counts as right only if the app asks which one.
- **Wrong entries saved**: the app wrote a wrong udhaar, payment or limit without asking. This is the number that matters most for trust; a miss that only asks again or says "say that again" is safe.
- Rows marked "synthetic" are typed transcripts, not recordings. Record real speakers on /bench.html for real numbers.

## Rules only (no API key)

| Language | Sentences | Intent | Amount | Customer | All correct | Wrong entries saved | Correct in top 3 alternatives |
|---|---|---|---|---|---|---|---|
| Hindi | 28 | 89% | 100% | 91% | **89%** | 0 | – |
| Telugu | 14 | 100% | 100% | 100% | **100%** | 0 | – |
| Marathi | 6 | 83% | 100% | 80% | **83%** | 0 | – |
| Tamil | 6 | 100% | 100% | 100% | **100%** | 0 | – |
| Bengali | 6 | 83% | 100% | 80% | **83%** | 0 | – |
| English | 12 | 100% | 100% | 89% | **92%** | 0 | – |
| **All** | 72 | 93% | 100% | 91% | **92%** | 0 | – |

### Misses (6)

| Id | Said | Expected | Got | Saved a wrong entry? | Note |
|---|---|---|---|---|---|
| hi-08 | अब्दुल का हिसाब बताओ | balance · c3 | summary | no (asked or refused) | hard: 'hisaab' also means today's summary |
| hi-09 | किसका सबसे ज्यादा बाकी है | dues | balance | no (asked or refused) |  |
| hi-24 | अब्दुल ने पूरा पैसा चुका दिया | payment · c3 | unknown | no (asked or refused) | hard: 'paid it all', no number spoken |
| en-09 | Add 350 to Abdul's account | credit · 350 · c3 | credit · 350 · choose | no (asked or refused) |  |
| mr-06 | लक्ष्मीला आठवण करून दे | remind · c4 | unknown | no (asked or refused) |  |
| bn-06 | লক্ষ্মীকে মনে করিয়ে দাও | remind · c4 | unknown | no (asked or refused) |  |
