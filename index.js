import cron from 'node-cron';
import { config, validateConfig } from './src/config.js';
import { app, processEmails } from './src/server.js';
import { fetchTodaysEmails } from './src/gmail.js';

const PORT = process.env.PORT || 3000;

async function runNightly() {
  console.log('[cron] Running nightly job...');
  try {
    const emails = await fetchTodaysEmails(config);
    console.log(`[cron] Found ${emails.length} emails`);
    const stats = await processEmails(emails);
    console.log(`[cron] Done — logged: ${stats.logged}, errors: ${stats.errors}, skipped: ${stats.skipped}`);
  } catch (e) {
    console.error('[cron] Error:', e.message);
  }
}

validateConfig();

// Start Express server
app.listen(PORT, () => {
  console.log(`Expense Tracker API running on http://localhost:${PORT}`);
  console.log('Endpoints:');
  console.log('  GET  /health');
  console.log('  GET  /api/auth/start');
  console.log('  GET  /api/auth/callback');
  console.log('  POST /api/run          (X-API-Key required)');
  console.log('  POST /api/backfill     (X-API-Key required) body: { from, to }');
  console.log('  GET  /api/status       (X-API-Key required)');
});

// Schedule nightly at 11 PM IST
cron.schedule('0 23 * * *', runNightly, { timezone: 'Asia/Kolkata' });
