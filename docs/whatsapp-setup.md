# Switch on WhatsApp entries (about 15 minutes)

The code is done: a shopkeeper messages the shop's WhatsApp number ("Ramesh ne 200 udhaar liye") and gets the same reply the app would speak, plus a link to the customer's statement. Every phone number gets its own private ledger.

These steps need your own Meta account, so only you can do them. Nothing here costs money for testing.

## 1. Create the Meta app
1. Go to developers.facebook.com, sign in, and open **My Apps → Create app**.
2. Choose the **Business** type (or **Other → Business**), name it "Kirana Khata", and create it.
3. On the app's dashboard, find **WhatsApp** and click **Set up**.

## 2. Get the test number and token
Open **WhatsApp → API Setup**.
- **Temporary access token:** copy it. It lasts 24 hours. For the finale, create a permanent token: Business settings → Users → System users → Add, give it the app and WhatsApp permissions, then Generate token.
- **Phone number ID** (under the test number): copy it.
- **To:** add the phones that will test (up to 5) and confirm each with the code WhatsApp sends.

## 3. Put the values into Vercel
Vercel → the `kirana-khata` project → **Settings → Environment Variables**. Add:

| Name | Value |
|---|---|
| `WHATSAPP_VERIFY_TOKEN` | Any string you make up, e.g. `khata-finale-2026` |
| `WHATSAPP_TOKEN` | The access token |
| `WHATSAPP_PHONE_NUMBER_ID` | The phone number ID |
| `WHATSAPP_APP_SECRET` | App settings → Basic → App secret (recommended: rejects fake webhooks) |

Then **Deployments → ⋯ → Redeploy**, so the new values are used.

## 4. Point Meta at the app
**WhatsApp → Configuration → Webhook → Edit**:
- **Callback URL:** `https://kirana-khata-eta.vercel.app/api/whatsapp`
- **Verify token:** the same string as `WHATSAPP_VERIFY_TOKEN`

Click **Verify and save**, then under **Webhook fields** subscribe to **messages**.

## 5. Try it
From a phone you added in step 2, send a WhatsApp message to the test number:

| Send | Reply |
|---|---|
| `help` | Example sentences |
| `Ramesh ne 200 udhaar liye` | "Ramesh, ₹200 added on credit…" and a statement link |
| `ramesh 100` | It reads the entry back and asks; answer `haan` |
| `lang te`, then `రమేష్ బాకీ ఎంత?` | The reply in Telugu |
| `ledger` | Who owes the most |

**Voice notes:** they get a polite "please type it" reply until a speech service is switched on. See `docs/finale-plan.md`.

## If it doesn't reply
- **Verify and save fails:** the verify token in Meta and in Vercel differ, or you didn't redeploy after adding it.
- **No reply:** check that the phone is in the **To** list, and that the token hasn't expired (temporary tokens last 24 hours).
- **Vercel logs:** Project → Logs, filter by `/api/whatsapp`.
- **Webhooks rejected (401):** `WHATSAPP_APP_SECRET` doesn't match the app secret. Fix it, or remove the variable.
- **Local testing:** run `node server.js` and expose it with a tunnel, for example `cloudflared tunnel --url http://localhost:3000`. Use the tunnel URL plus `/api/whatsapp` as the callback.
