import { google } from 'googleapis';
import { COL } from './config.js';

function getSheetsClient(config) {
  const auth = new google.auth.OAuth2(config.google.clientId, config.google.clientSecret);
  auth.setCredentials({ refresh_token: config.google.refreshToken });
  return google.sheets({ version: 'v4', auth });
}

function getMonthTabName() {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' }).format(new Date());
}

async function getOrCreateMonthTab(sheets, spreadsheetId) {
  const monthName = getMonthTabName();
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const exists = meta.data.sheets.some(s => s.properties.title === monthName);

  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title: monthName } } }],
      },
    });

    const headers = ['Date', 'Amount', 'Credit/Debit', 'Category', 'Sub-category', 'Merchant', 'Bank/Card', 'Payment Type', 'Remark', 'Message ID'];
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${monthName}!A1`,
      valueInputOption: 'RAW',
      requestBody: { values: [headers] },
    });
  }

  return monthName;
}

async function isDuplicate(sheets, spreadsheetId, sheetName, messageId) {
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${sheetName}!J2:J`,
    });
    const rows = res.data.values || [];
    return rows.some(row => row[0] === messageId);
  } catch {
    return false;
  }
}

export async function writeToSheet(config, parsed, messageId) {
  const sheets = getSheetsClient(config);
  const sheetName = await getOrCreateMonthTab(sheets, config.spreadsheetId);

  if (await isDuplicate(sheets, config.spreadsheetId, sheetName, messageId)) return false;

  await sheets.spreadsheets.values.append({
    spreadsheetId: config.spreadsheetId,
    range: `${sheetName}!A1`,
    valueInputOption: 'RAW',
    requestBody: {
      values: [[
        parsed.date,
        parsed.amount,
        parsed.type,
        parsed.category,
        parsed.sub_category,
        parsed.merchant || '',
        parsed.bank_or_card || '',
        parsed.payment_type,
        '',
        messageId,
      ]],
    },
  });

  return true;
}

export async function logError(config, subject, body, reason) {
  const sheets = getSheetsClient(config);
  const spreadsheetId = config.spreadsheetId;
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const exists = meta.data.sheets.some(s => s.properties.title === 'Errors');

  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests: [{ addSheet: { properties: { title: 'Errors' } } }] },
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: 'Errors!A1',
      valueInputOption: 'RAW',
      requestBody: { values: [['Date', 'Email Subject', 'Raw Body', 'Error Reason']] },
    });
  }

  const dateStr = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date()).replace(/\//g, '-');
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: 'Errors!A1',
    valueInputOption: 'RAW',
    requestBody: { values: [[dateStr, subject, body.substring(0, 500), reason]] },
  });
}
