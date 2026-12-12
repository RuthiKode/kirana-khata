# Kirana Khata accuracy report

Generated 2026-12-12 18:00 UTC from bench\data\multilingual.jsonl, bench\data\speech.jsonl, bench\data\synthetic.jsonl.

- **All correct**: intent, amount and customer all right. A sentence about two customers named Anil counts as right only if the app asks which one.
- **Asked first**: the app read the entry back, asked which customer, or asked for a yes before saving. Safe, but each one costs the shopkeeper a second.
- **Wrong entries saved**: the app wrote a wrong udhaar, payment or limit without asking. This is the number that matters most for trust; a miss that only asks again or says "say that again" is safe.
- Rows marked "synthetic" are typed transcripts, not recordings. Record real speakers on /bench.html for real numbers.

## Rules only (no API key)

| Language | Sentences | Intent | Amount | Customer | All correct | Wrong entries saved | Asked first | Correct in any guess |
|---|---|---|---|---|---|---|---|---|
| English | 15 | 100% | 100% | 100% | **100%** | 0 | 7% | – |
| Hindi | 43 | 98% | 100% | 100% | **98%** | 0 | 23% | 100% |
| Telugu | 17 | 100% | 100% | 100% | **100%** | 0 | 6% | – |
| Marathi | 6 | 100% | 100% | 100% | **100%** | 0 | 0% | – |
| Tamil | 7 | 100% | 100% | 100% | **100%** | 0 | 0% | – |
| Bengali | 7 | 100% | 100% | 100% | **100%** | 0 | 14% | – |
| Kannada | 9 | 100% | 100% | 100% | **100%** | 0 | 0% | – |
| Malayalam | 8 | 100% | 100% | 100% | **100%** | 0 | 13% | – |
| Gujarati | 7 | 100% | 100% | 100% | **100%** | 0 | 0% | – |
| Punjabi | 7 | 100% | 100% | 100% | **100%** | 0 | 0% | – |
| **All** | 126 | 99% | 100% | 100% | **99%** | 0 | 11% | 100% |

| Source | Sentences | Intent | Amount | Customer | All correct | Wrong entries saved | Asked first | Correct in any guess |
|---|---|---|---|---|---|---|---|---|
| multilingual | 40 | 100% | 100% | 100% | **100%** | 0 | 10% | 100% |
| speech | 10 | 100% | 100% | 100% | **100%** | 0 | 20% | – |
| synthetic | 76 | 99% | 100% | 100% | **99%** | 0 | 11% | – |

### Misses (1)

| Id | Said | Expected | Got | Saved a wrong entry? | Note |
|---|---|---|---|---|---|
| hi-24 | अब्दुल ने पूरा पैसा चुका दिया | payment · c3 | settle · c3 | no (asked or refused) | hard: 'paid it all', no number spoken |
