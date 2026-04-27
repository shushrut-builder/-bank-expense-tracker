import { google } from 'googleapis';
import { BANK_DOMAINS } from './config.js';

function getGmailClient(config) {
  const auth = new google.auth.OAuth2(config.google.clientId, config.google.clientSecret);
  auth.setCredentials({ refresh_token: config.google.refreshToken });
  return google.gmail({ version: 'v1', auth });
}

function buildBankDomainQuery() {
  return '{' + BANK_DOMAINS.map(d => 'from:@' + d).join(' ') + '}';
}

function looksLikeBankAlert(subject, body) {
  const text = (subject + ' ' + body).toLowerCase();
  const isSecurityAlert = /security alert|sign.?in attempt|new device|unusual activity|allowed .* access/i.test(text);
  const isUpcomingPayment = /upcoming|e-mandate|auto payment|scheduled payment|mandate registered/i.test(text);
  if (isSecurityAlert || isUpcomingPayment) return false;

  const hasTransactionKeyword = /debited|credited|transaction|balance|account|txn|transfer|paid|sent|received/.test(text);
  const hasCurrencyAmount = /₹|inr|rs\.?\s*\d/.test(text);
  return hasTransactionKeyword && hasCurrencyAmount;
}

function formatDate(date, tz = 'Asia/Kolkata') {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(date).replace(/-/g, '/');
}

function isSameDay(date1, date2, tz = 'Asia/Kolkata') {
  return formatDate(date1, tz) === formatDate(date2, tz);
}

async function getMessageBody(gmail, messageId) {
  const msg = await gmail.users.messages.get({ userId: 'me', id: messageId, format: 'full' });
  const payload = msg.data.payload;

  function extractText(parts, preferHtml = false) {
    if (!parts) return '';
    let htmlFallback = '';
    for (const part of parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return Buffer.from(part.body.data, 'base64').toString('utf-8');
      }
      if (part.mimeType === 'text/html' && part.body?.data) {
        htmlFallback = Buffer.from(part.body.data, 'base64').toString('utf-8');
      }
      if (part.parts) {
        const result = extractText(part.parts);
        if (result) return result;
      }
    }
    return htmlFallback.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  if (payload.body?.data) {
    const raw = Buffer.from(payload.body.data, 'base64').toString('utf-8');
    const stripped = payload.mimeType === 'text/html'
      ? raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      : raw;
    return stripped.substring(0, 2000);
  }
  return extractText(payload.parts).substring(0, 2000);
}

export async function fetchEmailsForDate(config, targetDate) {
  const gmail = getGmailClient(config);
  const tz = 'Asia/Kolkata';

  const afterDate = new Date(targetDate);
  afterDate.setDate(afterDate.getDate() - 1);
  const nextDate = new Date(targetDate);
  nextDate.setDate(nextDate.getDate() + 1);

  const query = [
    buildBankDomainQuery(),
    'after:' + formatDate(afterDate, tz),
    'before:' + formatDate(nextDate, tz),
  ].join(' ');

  const res = await gmail.users.messages.list({ userId: 'me', q: query, maxResults: 500 });
  const messages = res.data.messages || [];
  const emails = [];

  for (const { id } of messages) {
    const msg = await gmail.users.messages.get({ userId: 'me', id, format: 'metadata', metadataHeaders: ['Subject', 'Date'] });
    const headers = msg.data.payload.headers;
    const subject = headers.find(h => h.name === 'Subject')?.value || '';
    const msgDate = new Date(parseInt(msg.data.internalDate));

    if (!isSameDay(msgDate, targetDate, tz)) continue;

    const body = await getMessageBody(gmail, id);
    if (!looksLikeBankAlert(subject, body)) continue;

    emails.push({ messageId: id, subject, body, threadId: msg.data.threadId });
  }

  return emails;
}

export async function fetchTodaysEmails(config) {
  const gmail = getGmailClient(config);
  const tz = 'Asia/Kolkata';
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const query = [
    buildBankDomainQuery(),
    '-label:expense-logged',
    'after:' + formatDate(yesterday, tz),
  ].join(' ');

  const res = await gmail.users.messages.list({ userId: 'me', q: query, maxResults: 500 });
  const messages = res.data.messages || [];
  const emails = [];

  for (const { id } of messages) {
    const msg = await gmail.users.messages.get({ userId: 'me', id, format: 'metadata', metadataHeaders: ['Subject', 'Date'] });
    const headers = msg.data.payload.headers;
    const subject = headers.find(h => h.name === 'Subject')?.value || '';
    const msgDate = new Date(parseInt(msg.data.internalDate));

    if (!isSameDay(msgDate, today, tz)) continue;

    const body = await getMessageBody(gmail, id);
    if (!looksLikeBankAlert(subject, body)) continue;

    emails.push({ messageId: id, subject, body, threadId: msg.data.threadId });
  }

  return emails;
}

export async function applyExpenseLabel(config, threadId) {
  const gmail = getGmailClient(config);

  let labelId;
  const labelsRes = await gmail.users.labels.list({ userId: 'me' });
  const existing = labelsRes.data.labels.find(l => l.name === 'expense-logged');
  if (existing) {
    labelId = existing.id;
  } else {
    const created = await gmail.users.labels.create({ userId: 'me', requestBody: { name: 'expense-logged' } });
    labelId = created.data.id;
  }

  await gmail.users.threads.modify({ userId: 'me', id: threadId, requestBody: { addLabelIds: [labelId] } });
}
