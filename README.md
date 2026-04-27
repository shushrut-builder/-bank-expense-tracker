# Bank Expense Tracker

Automatically reads your Indian bank alert emails via Gmail, parses transaction details using an LLM (Claude or GPT), and logs them into a Google Sheet — organized by month.

## How it works

1. A nightly cron job (11 PM IST) scans your Gmail for bank alert emails
2. Each email is filtered to check if it looks like a real transaction
3. The LLM extracts: date, amount, type, category, merchant, bank/card, payment type
4. The row is written to the current month's tab in your Google Sheet
5. The email is labelled `expense-logged` so it's never processed twice

You can also trigger a run manually or backfill a past date range via the REST API.

---

## Prerequisites

- Node.js 18+
- A Google account with Gmail and Google Sheets
- A Google Cloud project with Gmail API + Sheets API enabled
- An Anthropic API key (Claude) **or** an OpenAI API key

---

## Setup

### 1. Google Cloud — create OAuth credentials

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create a new project (or use an existing one)
3. Enable **Gmail API** and **Google Sheets API**
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth 2.0 Client ID**
5. Application type: **Web application**
6. Add `http://localhost:3000/api/auth/callback` to **Authorised redirect URIs**
7. Download the credentials — you'll need the **Client ID** and **Client Secret**

### 2. Google Sheet

1. Create a new Google Sheet
2. Copy the **Spreadsheet ID** from the URL:
   `https://docs.google.com/spreadsheets/d/**SPREADSHEET_ID**/edit`

### 3. Clone and install

```bash
git clone https://github.com/shushrut-builder/bank-expense-tracker.git
cd bank-expense-tracker
npm install
```

### 4. Configure environment

```bash
cp .env.example .env
```

Fill in `.env`:

```env
PORT=3000
API_KEY=choose-any-secret-string       # used to protect your API endpoints

GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REFRESH_TOKEN=                  # filled in step 5

SPREADSHEET_ID=your-sheet-id

LLM_PROVIDER=claude                    # or: openai
ANTHROPIC_API_KEY=                     # if using claude
OPENAI_API_KEY=                        # if using openai
```

### 5. Get your Google refresh token

Start the server:

```bash
node index.js
```

Then open:

```
http://localhost:3000/api/auth/start
```

This returns a Google OAuth URL. Open it in a browser, log in with your Gmail account, and grant access. You'll be redirected back and shown your `refresh_token`. Copy it into `.env` as `GOOGLE_REFRESH_TOKEN`.

Restart the server.

---

## API Endpoints

All endpoints except `/health` and `/api/auth/*` require the header:

```
X-API-Key: <your API_KEY from .env>
```

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check |
| GET | `/api/auth/start` | Returns Google OAuth URL |
| GET | `/api/auth/callback` | OAuth callback — returns refresh token |
| POST | `/api/run` | Process today's unlogged emails |
| POST | `/api/backfill` | Process a past date range |
| GET | `/api/status` | Stats from the last run |

### Backfill example

```bash
curl -X POST http://localhost:3000/api/backfill \
  -H "X-API-Key: your-api-key" \
  -H "Content-Type: application/json" \
  -d '{ "from": "01-04-2026", "to": "07-04-2026" }'
```

Dates must be in `DD-MM-YYYY` format.

---

## Google Sheet structure

Each month gets its own tab (e.g. `April 2026`) with these columns:

| Date | Amount | Credit/Debit | Category | Sub-category | Merchant | Bank/Card | Payment Type | Remark | Message ID |
|------|--------|--------------|----------|--------------|----------|-----------|--------------|--------|------------|

A separate **Errors** tab logs any emails that couldn't be parsed.

---

## Hosting (optional)

To run this 24/7 without keeping your laptop on:

**Railway (recommended for beginners)**
1. Push this repo to GitHub
2. Go to [railway.app](https://railway.app), create a new project from your repo
3. Add all `.env` variables in the Railway dashboard
4. Deploy — Railway keeps it running and the cron fires automatically

**Other options:** Render, Fly.io, any VPS (DigitalOcean, Hetzner)

---

## Supported banks

Emails are filtered by sender domain. Currently includes 45+ Indian banks:

HDFC, SBI, ICICI, Axis, Kotak, IndusInd, Yes Bank, IDFC First, Federal, PNB, Bank of Baroda, Bank of India, Canara, Union Bank, Indian Bank, Central Bank, Bank of Maharashtra, UCO, IOB, Punjab & Sind, RBL, Bandhan, South Indian Bank, Karnataka Bank, City Union, Karur Vysya, DCB, CSB, AU Small Finance, Equitas, Ujjivan, Jana, ESAF, Fincare, Utkarsh, Paytm Payments Bank, Airtel Payments Bank, IPPB, Fino, HSBC, Standard Chartered, DBS, American Express.

If your bank is missing, add its sender domain to the `BANK_DOMAINS` array in `src/config.js`.

---

## Customising categories

Edit `CATEGORY_TAXONOMY` in `src/config.js` to change or add categories and sub-categories. The LLM uses this list when classifying transactions.

---

## Troubleshooting

**`logged: 0, errors: 0, skipped: 0`**
Your bank emails may be HTML-only — this is handled automatically. Check that:
- The Gmail OAuth scope includes `gmail.modify`
- Your bank's sender domain is in `BANK_DOMAINS`
- The emails contain a currency amount (₹ / INR / Rs.)

**`Unauthorized`**
The `X-API-Key` header doesn't match the `API_KEY` in your `.env`.

**LLM parse failure**
Check the **Errors** tab in your sheet — it logs the raw email body and error reason.
