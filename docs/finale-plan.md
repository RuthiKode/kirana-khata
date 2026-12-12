# Finale build plan (Sun 13 Dec, 5-hour sprint)

**Goal: mentors use it off-script and it holds up.** Round 1 weighs build depth 50%, live reliability 20%, voice-first flow 15%, user fit 15%.

Check-in 7:30–7:45 AM, Gate 6. No Wispr Flow API access is provided (finale FAQ 12); finalists get Flow Pro, which works as a voice keyboard.

## Before the sprint
- Deploy the latest code and set `PENDING_SECRET` in Vercel.
- Test with a headset on a phone against the hosted HTTPS link (the mic does not work on a LAN IP).
- Decide on a second speech service (your own key). It is what WhatsApp voice notes need.

## The 5 hours

| Hours | Work | Done when |
|---|---|---|
| 0–1 | Smoke test on stage Wi-Fi and hotspot; three people each say 20 of their own sentences | A list of what failed |
| 1–3 | Fix those, plus mentor feedback; each fix gets a test | `npm test` and `npm run bench` pass, 0 wrong entries saved |
| 3–4 | Only if a speech key works: WhatsApp voice note to entry, always read back | A Hindi note logs an entry after `haan` |
| 4–5 | Freeze. Rehearse the demo, record the backup video | Demo runs twice without a slip |

## Demo script (90 seconds)
1. **Dispute.** "I never took that." Play Ramesh's voice receipt.
2. **Speak.** "Ramesh ko 500 ka saman diya": read-back with the reason, then *haan*.
3. **Mistake.** "Nahi, 500 nahi, 350 tha": the entry is corrected, the original stays in history.
4. **Telugu.** "రమేష్ మొత్తం డబ్బు ఇచ్చాడు": it offers the exact balance.
5. **Close.** 10 languages, 0 wrong entries saved in the bench, free for shopkeepers.

## Risks
| Risk | Fallback |
|---|---|
| Noisy hall | Headset; type with Flow dictation into the box |
| Stage Wi-Fi fails | Own hotspot; `?demo` guided demo runs from the cached app |
| Vercel starts a fresh instance | Follow-up answers still work; the browser restores its ledger on reload |
