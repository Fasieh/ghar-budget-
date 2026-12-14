# Ghar Budget

A family shopping list and monthly spending tracker for one home. Anyone can add what's needed, the person who buys it logs the amount (by voice or typing), and everyone sees the month's spending live.

Costs nothing to run: Supabase free tier (database and login), Vercel free tier (hosting), the phone's built-in speech recognition, and an optional free Gemini key for smarter voice parsing.

## What it does

- **Speak tab (home):** tap the mic and say "bought 2 kg doodh and bread for 650" or "Ammi needs atta, urgent". The app fills in the items, amount, category and who paid or asked, then shows a card to check and save with one tap. "Type instead" does the same with typed text.
- **List tab:** the shared shopping list. Tap the items you bought, then press "I bought N items" and enter the amount. Those items are ticked off for everyone.
- **Month tab:** spent vs budget, a month-end forecast, spending by category, who paid what, and every entry (with what was said, if it came from voice).
- **Settings:** invite code with WhatsApp share, monthly budget (admin only), member roles.

Rules the app keeps:
- If one amount covers several items ("milk and bread for 650"), it is saved as **one Rs 650 entry with 2 items**. Prices are never made up per item, so the price history stays honest.
- Members can add, buy and delete their own entries. Admins also set the budget, change roles and can delete any entry. There is always at least one admin.
- Joining needs the family code plus a name and 4-number PIN. Five wrong PINs lock that name for 15 minutes.

## Setup (about 15 minutes, all free, no card needed)

### 1. Put the code on GitHub
Create a free account at github.com, make a new **private** repository called `ghar-budget`, and upload this folder (everything except `node_modules` and `dist`).

### 2. Create the database (Supabase)
1. Sign up at supabase.com and create a new project (any name, pick the **Mumbai** or **Singapore** region for speed from Pakistan).
2. Open **SQL Editor → New query**, paste the whole of `supabase/schema.sql`, and press **Run**.
3. Open **Authentication → Sign In / Providers** and switch on **Allow anonymous sign-ins**. (Family members join with a code + PIN, not email.)
4. Open **Project Settings → API** and copy the **Project URL** and the **anon public** key.

### 3. Put it online (Vercel)
1. Sign up at vercel.com with your GitHub account and click **Add New → Project**, then pick `ghar-budget`.
2. Under **Environment Variables** add:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = the anon public key
3. Click **Deploy**. You get a link like `ghar-budget.vercel.app`.

### 4. Start using it
1. Open the link in Chrome on your phone, choose **Start a new family**, and write your name and a PIN. You are the admin.
2. Open ⚙️ Settings and set the monthly budget, then press **Share on WhatsApp** to send the invite to the family.
3. On each phone, open the link and use Chrome's menu → **Add to Home screen** (on iPhone: Safari → Share → **Add to Home Screen**). It then opens like a normal app.

### 5. Optional: smarter voice with free AI
The built-in parser handles common English and Roman Urdu phrases. For messier sentences, add a free Gemini key:
1. Get a key at aistudio.google.com/apikey (Google account, no card).
2. In Vercel → Project → Settings → Environment Variables, add `GEMINI_API_KEY` = your key, then redeploy.

If the key is missing, slow (more than 6 seconds) or over its free limit, the app quietly uses the built-in parser, so saving never breaks. Note that Google may use free-tier requests to improve its models, so only the spoken sentence and family first names are sent.

## Limits of the free setup
- **Voice needs internet** and works best in Chrome. Firefox has no voice support, so the app shows the typing box there.
- **Urdu script mode** (`اردو` in the language menu) gives Urdu text that the built-in parser understands less well. Most people get better results in "English / Roman Urdu" mode, even when speaking Urdu words. With a Gemini key, both work.
- **Supabase pauses a free project after 7 days with no use.** Daily use keeps it awake. If it ever pauses, press "Restore" in the Supabase dashboard.
- **No offline saving yet.** The app opens without signal, but saving needs a connection.

## For developers
```bash
npm install
cp .env.example .env.local   # fill in the Supabase values
npm run dev                  # http://localhost:5173
npx vitest run               # parser tests
npm run build
```
- `src/lib/parser.ts`: free offline speech → fields parser (English + Roman Urdu), tested in `parser.test.ts`
- `src/lib/understand.ts`: tries `/api/parse` (Gemini) first, falls back to the parser
- `api/parse.ts`: Vercel function; only signed-in family members can call it
- `supabase/schema.sql`: tables, row-level security, and the join / log-purchase functions
