import 'dotenv/config';
import { google } from 'googleapis';
import http from 'http';
import { URL } from 'url';

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  'http://localhost:3000/callback'
);

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/spreadsheets',
];

const authUrl = oauth2Client.generateAuthUrl({ access_type: 'offline', scope: SCOPES, prompt: 'consent' });

console.log('\nOpen this URL in your browser:\n');
console.log(authUrl);
console.log('\nWaiting for callback...\n');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost:3000');
  const code = url.searchParams.get('code');
  if (!code) { res.end('No code found'); return; }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    res.end('Auth complete. Copy the refresh token below into your .env file.');
    console.log('\n✓ GOOGLE_REFRESH_TOKEN=' + tokens.refresh_token + '\n');
    server.close();
  } catch (e) {
    res.end('Error: ' + e.message);
    server.close();
  }
});

server.listen(3000);
