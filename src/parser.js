import fetch from 'node-fetch';
import { CATEGORY_TAXONOMY } from './config.js';

function buildTaxonomyString() {
  return Object.entries(CATEGORY_TAXONOMY)
    .map(([cat, subs]) => cat + ': ' + subs.join(', '))
    .join('\n');
}

function buildPrompt(subject, body) {
  return `Extract transaction details from this bank/credit card alert email.

Email Subject: ${subject}
Email Body: ${body}

If not a transaction alert (OTP, promotional, statement) → return: {"error": "not_a_transaction"}

Return ONLY a JSON object:
{
  "date": "DD-MM-YYYY",
  "amount": <positive number, no currency symbol>,
  "type": "Credit" or "Debit",
  "category": <exact taxonomy string>,
  "sub_category": <exact taxonomy string>,
  "merchant": <normalized name or null>,
  "bank_or_card": <e.g. "HDFC Bank", "ICICI Sapphiro", or null>,
  "payment_type": "Bank Debit" or "Credit Card"
}

FIELD RULES:
- date: DD-MM-YYYY. Missing year → current year; if future date → previous year.
- amount: Positive number only.
- type: "Debit" = money going out. "Credit" = money coming in.
- payment_type: Check in this order:
  (a) VPA/UPI handle in email (e.g. gpay-creditcard@okpayaxis, cc@ybl, creditcard@ok*) → "Credit Card"
  (b) Explicit mention of credit card → "Credit Card"
  (c) UPI, debit card, net banking, bank account → "Bank Debit"
  (d) For incoming credits → "Bank Debit" unless credited to a credit card account
- merchant: Normalize aggressively. "ZOMATO INTERNET PVT LTD" / "ZOMATO*ORDER" → "Zomato". null if not found.
- bank_or_card: null if not determinable.
- Unresolvable category → "Other" / "Other".
- Never use merchant name alone to determine category — use full email context.

CLASSIFICATION RULES (apply in order, first match wins):
1. Credit card bill/outstanding payment → Finance / Credit Card Payment
2. Refund or reversal → Income / Refund, type: "Credit"
3. Salary/payroll credit → Income / Salary, type: "Credit"
4. Cashback credited → Income / Cashback, type: "Credit"
5. Interest earned (savings/FD) → Income / Interest, type: "Credit"
6. Dividend received → Income / Dividend, type: "Credit"
7. UPI received from individual → Transfers / UPI Transfer, type: "Credit"
8. NEFT/RTGS/IMPS received → Transfers / Bank Transfer, type: "Credit"
9. UPI sent to individual (not business) → Transfers / UPI Transfer
10. Wallet top-up (Paytm, PhonePe, etc.) → Transfers / Wallet Top-up
11. Insurance premium (LIC, term, health policy) → Finance / Insurance Premium
12. Insurance at pharmacy/hospital → Health / Insurance
13. Books for education/courses → Education / Books
14. Books from retail (Amazon, Flipkart) → Shopping / Books
15. OTT/streaming (Netflix, Spotify, Hotstar) → Subscriptions / OTT
16. SaaS tools/software subscriptions → Subscriptions / SaaS Tools

TAXONOMY (exact strings only):
${buildTaxonomyString()}

Return ONLY the JSON. No explanation, no markdown.`;
}

function applyOverrides(parsed, body) {
  const text = body.toLowerCase();

  if (/creditcard|crcard|ccpay|\.cc@|credit\.card|hdfccrcd|axisneftcc/i.test(text)) {
    parsed.category = 'Finance';
    parsed.sub_category = 'Credit Card Payment';
    return;
  }
  if (/netflix|spotify|hotstar|primevideo|prime video|youtube|disney|zee5|sonyliv|jiocinema|apple music/i.test(text)) {
    parsed.category = 'Subscriptions';
    parsed.sub_category = 'OTT';
    return;
  }
  if (/zomato|swiggy|blinkit|zepto|dunzo|bigbasket/i.test(text)) {
    parsed.category = 'Food & Dining';
    parsed.sub_category = 'Food Delivery';
    return;
  }
  if (/\buber\b|\bola\b|rapido|yulu/i.test(text)) {
    parsed.category = 'Transport';
    parsed.sub_category = 'Cab/Auto';
    return;
  }
  if (/\biocl\b|\bhpcl\b|\bbpcl\b|indian oil|petrol pump/i.test(text)) {
    parsed.category = 'Transport';
    parsed.sub_category = 'Fuel';
    return;
  }
  if (/\blic\b|hdfc life|icici pru|bajaj allianz|star health|niva bupa|tata aia|max life|sbi life/i.test(text)) {
    parsed.category = 'Finance';
    parsed.sub_category = 'Insurance Premium';
    return;
  }
}

function validateParsedTransaction(parsed) {
  if (!parsed) { console.log('Validation failed: parsed is null'); return false; }

  if (typeof parsed.date !== 'string') { console.log('Validation failed: date not a string —', parsed.date); return false; }
  if (/^\d{2}-\d{2}-\d{2}$/.test(parsed.date)) {
    parsed.date = parsed.date.slice(0, 6) + '20' + parsed.date.slice(6);
  }
  if (!/^\d{2}-\d{2}-\d{4}$/.test(parsed.date)) { console.log('Validation failed: bad date format —', parsed.date); return false; }

  if (typeof parsed.amount !== 'number' || parsed.amount <= 0) { console.log('Validation failed: bad amount —', parsed.amount); return false; }

  if (parsed.type !== 'Credit' && parsed.type !== 'Debit') { console.log('Validation failed: bad type —', parsed.type); return false; }

  if (!CATEGORY_TAXONOMY[parsed.category]) { console.log('Validation failed: unknown category —', parsed.category); return false; }

  if (!CATEGORY_TAXONOMY[parsed.category].includes(parsed.sub_category)) { console.log('Validation failed: bad sub_category —', parsed.sub_category, 'for', parsed.category); return false; }

  if (parsed.bank_or_card !== null && typeof parsed.bank_or_card !== 'string') { console.log('Validation failed: bad bank_or_card —', parsed.bank_or_card); return false; }

  if (parsed.payment_type !== 'Bank Debit' && parsed.payment_type !== 'Credit Card') { console.log('Validation failed: bad payment_type —', parsed.payment_type); return false; }

  return true;
}

async function parseWithClaude(subject, body, apiKey) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'claude-haiku-4-5-20251001', max_tokens: 1024, messages: [{ role: 'user', content: buildPrompt(subject, body) }] }),
  });
  const json = await res.json();
  if (json.error) { console.log('Anthropic error:', json.error.message); return null; }
  const text = json.content?.[0]?.text;
  if (!text) { console.log('Anthropic returned no content'); return null; }
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) { console.log('Anthropic response has no JSON:', text); return null; }
  return JSON.parse(match[0]);
}

async function parseWithGPT(subject, body, apiKey) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: buildPrompt(subject, body) }], temperature: 0, response_format: { type: 'json_object' } }),
  });
  const json = await res.json();
  if (json.error) { console.log('OpenAI error:', json.error.message); return null; }
  if (!json.choices?.length) { console.log('OpenAI returned no choices'); return null; }
  return JSON.parse(json.choices[0].message.content);
}

export async function parseTransaction(config, subject, body) {
  try {
    const parsed = config.llmProvider === 'claude'
      ? await parseWithClaude(subject, body, config.anthropicApiKey)
      : await parseWithGPT(subject, body, config.openaiApiKey);

    if (!parsed) return null;
    if (parsed.error === 'not_a_transaction') { console.log('Skipped non-transaction:', subject); return 'skip'; }

    applyOverrides(parsed, body);
    return validateParsedTransaction(parsed) ? parsed : null;
  } catch (e) {
    console.log('parseTransaction exception:', e.message);
    return null;
  }
}
