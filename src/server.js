import express from 'express';
import { google } from 'googleapis';
import { config, validateConfig } from './config.js';
import { fetchTodaysEmails, fetchEmailsForDate } from './gmail.js';
import { parseTransaction } from './parser.js';
import { writeToSheet, logError } from './sheets.js';
import { applyExpenseLabel } from './gmail.js';

const app = express();
app.use(express.json());

const sleep = ms => new Promise(r => setTimeout(r, ms));

// in-memory last run stats
let lastRun = null;

// ─── Auth middleware ───────────────────────────────────────────────────────────
function requireApiKey(req, res, next) {
  const key = req.headers['x-api-key'];
  if (!key || key !== process.env.API_KEY) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// ─── Core pipeline ────────────────────────────────────────────────────────────
async function processEmails(emails) {
  const stats = { logged: 0, errors: 0, skipped: 0, totalDebit: 0, totalCredit: 0, errorSubjects: [] };

  for (const email of emails) {
    try {
      const parsed = await parseTransaction(config, email.subject, email.body);

      if (parsed === 'skip') { stats.skipped++; continue; }

      if (!parsed) {
        await logError(config, email.subject, email.body, 'LLM parse failure or validation error');
        stats.errors++;
        stats.errorSubjects.push(email.subject);
        continue;
      }

      const written = await writeToSheet(config, parsed, email.messageId);
      if (written) {
        await applyExpenseLabel(config, email.threadId);
        stats.logged++;
        if (parsed.type === 'Debit') stats.totalDebit += parsed.amount;
        else stats.totalCredit += parsed.amount;
      }
    } catch (e) {
      await logError(config, email.subject, email.body, 'Unexpected error: ' + e.message);
      stats.errors++;
      stats.errorSubjects.push(email.subject);
    }
    await sleep(1000);
  }

  return stats;
}

function parseDMY(str) {
  const [d, m, y] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function getDatesInRange(from, to) {
  const dates = [];
  const current = new Date(from);
  const end = new Date(to);
  while (current <= end) {
    dates.push(new Date(current));
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

// ─── Routes ───────────────────────────────────────────────────────────────────

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// OAuth start — returns auth URL
app.get('/api/auth/start', (req, res) => {
  const oauth2Client = new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    process.env.OAUTH_REDIRECT_URI || 'http://localhost:3000/api/auth/callback'
  );
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: ['https://www.googleapis.com/auth/gmail.modify', 'https://www.googleapis.com/auth/spreadsheets'],
    prompt: 'consent',
  });
  res.json({ url });
});

// OAuth callback — exchanges code for refresh token
app.get('/api/auth/callback', async (req, res) => {
  const { code } = req.query;
  if (!code) return res.status(400).json({ error: 'Missing code' });

  try {
    const oauth2Client = new google.auth.OAuth2(
      config.google.clientId,
      config.google.clientSecret,
      process.env.OAUTH_REDIRECT_URI || 'http://localhost:3000/api/auth/callback'
    );
    const { tokens } = await oauth2Client.getToken(code);
    res.json({ refresh_token: tokens.refresh_token, message: 'Add GOOGLE_REFRESH_TOKEN to your .env' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Run nightly — today's emails
app.post('/api/run', requireApiKey, async (req, res) => {
  try {
    const emails = await fetchTodaysEmails(config);
    const stats = await processEmails(emails);
    lastRun = { ...stats, runAt: new Date().toISOString(), mode: 'nightly' };
    res.json({ status: 'ok', ...stats });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Backfill — date range in body { from: "DD-MM-YYYY", to: "DD-MM-YYYY" }
app.post('/api/backfill', requireApiKey, async (req, res) => {
  const { from, to } = req.body;
  if (!from || !to) return res.status(400).json({ error: 'Missing from or to date (DD-MM-YYYY)' });

  const dateRegex = /^\d{2}-\d{2}-\d{4}$/;
  if (!dateRegex.test(from) || !dateRegex.test(to)) {
    return res.status(400).json({ error: 'Dates must be in DD-MM-YYYY format' });
  }

  try {
    const dates = getDatesInRange(parseDMY(from), parseDMY(to));
    const totals = { logged: 0, errors: 0, skipped: 0, totalDebit: 0, totalCredit: 0 };

    for (const date of dates) {
      const emails = await fetchEmailsForDate(config, date);
      const stats = await processEmails(emails);
      totals.logged += stats.logged;
      totals.errors += stats.errors;
      totals.skipped += stats.skipped;
      totals.totalDebit += stats.totalDebit;
      totals.totalCredit += stats.totalCredit;
    }

    lastRun = { ...totals, runAt: new Date().toISOString(), mode: 'backfill', from, to };
    res.json({ status: 'ok', from, to, days: dates.length, ...totals });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Status — last run stats
app.get('/api/status', requireApiKey, (req, res) => {
  if (!lastRun) return res.json({ status: 'no runs yet' });
  res.json(lastRun);
});

export { app, processEmails };
