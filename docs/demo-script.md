# Demo video script (under 3 minutes)

**Setup before recording**
- Run `docker compose up --build`, open http://localhost:3000 in Chrome and allow the microphone.
- Click **Reset demo data** in the footer.
- Record the screen with audio. Windows: Xbox Game Bar (Win + G) or OBS. Keep the speakers on so the app's spoken replies are recorded.
- Speak clearly at a normal pace. If a line is misheard, keep going: the app asking you to repeat is part of the demo.

| Time | You do / say | What viewers see |
|---|---|---|
| 0:00–0:15 | Say on camera or in voiceover: "Kirana shopkeepers write udhaar in a paper notebook. Entries get lost and chasing payment is awkward. Kirana Khata lets them do it by just talking." | App home screen |
| 0:15–0:40 | Hindi selected. Tap the mic: **"Ramesh ne 200 udhaar liye"**. Then tap **📩 ग्राहक को WhatsApp भेजें** | The reply is spoken and Ramesh's balance rises to ₹650. WhatsApp opens with the confirmation in Hindi, ending "📒 Kirana Khata" (don't send it) |
| 0:40–1:00 | Say: "A week later Ramesh says he never took it." Scroll to **Recent entries** and tap **▶** next to Ramesh's entry | **Your own voice plays back: the voice receipt.** This is the moment to land |
| 1:00–1:10 | Tap the mic: **"Sunita ne 500 diye"** | Payment recorded, and Sunita's balance drops |
| 1:10–1:25 | Tap the mic: **"Anil ne 100 udhaar liye"**. When it asks "Kaun se Anil?", say **"Sharma"** | The app asks which Anil and records it for Anil Sharma |
| 1:25–1:45 | Tap the mic: **"Abdul ne 15000 udhaar liye"**. When asked, say **"haan"** | The large amount is confirmed before saving |
| 1:45–2:05 | Tap **తెలుగు**, then the mic: **"రమేష్ బాకీ ఎంత?"** (Ramesh baaki entha?) | The reply comes back in Telugu |
| 2:05–2:20 | Tap **हिंदी**, then the mic: **"Lakshmi ko yaad dilao"**. Tap **WhatsApp** | A WhatsApp message in Hindi opens, prefilled |
| 2:20–2:35 | Tap the mic: **"Aaj ka hisaab"**, then **"Wapas karo"** | The day's summary is spoken, then the last entry and its recording are removed |
| 2:35–2:55 | Say: "Every entry is spoken, recorded and confirmed. No typing, no forms, no English needed. It works in six Indian languages, runs with one Docker command, and needs no API keys. Code is on GitHub." | GitHub repo page |

**Upload:** on YouTube, set visibility to **Unlisted**. Use the title "Kirana Khata – voice-first udhaar ledger (India Runs on Voice)" and paste the GitHub link in the description.

**Wispr Flow:** write the YouTube title and description by dictating them with Wispr Flow (hold Ctrl + Win and speak). That's real use of the hackathon's tool, and you can mention it truthfully.
