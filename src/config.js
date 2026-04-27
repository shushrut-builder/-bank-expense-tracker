import 'dotenv/config';

export const config = {
  google: {
    clientId:     process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN,
  },
  spreadsheetId: process.env.SPREADSHEET_ID,
  summaryEmail:  process.env.SUMMARY_EMAIL,
  llmProvider:   process.env.LLM_PROVIDER || 'openai',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY,
  openaiApiKey:    process.env.OPENAI_API_KEY,
  managed:       process.env.MANAGED === 'true',
};

export function validateConfig() {
  const required = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN', 'SPREADSHEET_ID', 'SUMMARY_EMAIL'];
  const missing = required.filter(k => !process.env[k]);
  if (missing.length) throw new Error('Missing env vars: ' + missing.join(', '));

  if (config.llmProvider === 'claude' && !config.anthropicApiKey) throw new Error('Missing ANTHROPIC_API_KEY');
  if (config.llmProvider === 'openai' && !config.openaiApiKey) throw new Error('Missing OPENAI_API_KEY');
}

export const BANK_DOMAINS = [
  'hdfcbank.net', 'hdfcbank.bank.in', 'hdfcbank.com',
  'sbi.co.in', 'alerts.sbi.co.in',
  'icicibank.com',
  'axisbank.com',
  'kotak.com', 'kotakbank.com',
  'indusind.com',
  'yesbank.in',
  'idfcfirstbank.com',
  'federalbank.co.in',
  'pnb.co.in',
  'bankofbaroda.com',
  'bankofindia.co.in',
  'canarabank.com',
  'unionbankofindia.com',
  'indianbank.in',
  'centralbankofindia.co.in',
  'bankofmaharashtra.in',
  'ucobank.com',
  'iob.in',
  'psbindia.com',
  'rblbank.com',
  'bandhanbank.com',
  'southindianbank.com',
  'karnatakabank.com',
  'cityunionbank.com',
  'kvb.co.in',
  'dcbbank.com',
  'csb.co.in',
  'aubank.in',
  'equitasbank.com',
  'ujjivansfb.in',
  'janabank.in',
  'esafbank.com',
  'fincarebank.com',
  'utkarshbank.com',
  'paytmbank.com',
  'airtelbank.com',
  'ippbonline.com',
  'finobank.com',
  'hsbc.co.in',
  'sc.com',
  'dbs.com',
  'americanexpress.com',
];

export const CATEGORY_TAXONOMY = {
  'Food & Dining':    ['Restaurants', 'Groceries', 'Food Delivery', 'Cafes', 'Alcohol'],
  'Transport':        ['Fuel', 'Cab/Auto', 'Metro/Bus', 'Parking', 'Toll', 'Flight', 'Train'],
  'Shopping':         ['Clothing', 'Electronics', 'Home & Kitchen', 'Personal Care', 'Books'],
  'Entertainment':    ['Movies', 'Gaming', 'Events', 'Sports'],
  'Health':           ['Pharmacy', 'Doctor/Hospital', 'Insurance', 'Gym/Fitness'],
  'Utilities':        ['Electricity', 'Water', 'Gas', 'Internet', 'Mobile Recharge'],
  'Travel':           ['Hotels', 'Holidays', 'Visa/Passport'],
  'Education':        ['Courses', 'Books', 'Tuition'],
  'Finance':          ['EMI', 'Loan Payment', 'Credit Card Payment', 'Investment', 'Mutual Funds', 'Insurance Premium'],
  'Transfers':        ['Bank Transfer', 'UPI Transfer', 'Wallet Top-up'],
  'Income':           ['Salary', 'Cashback', 'Interest', 'Dividend', 'Refund', 'Other Income'],
  'Fees & Charges':   ['Bank Charges', 'Late Fees', 'Processing Fees'],
  'Subscriptions':    ['OTT', 'SaaS Tools', 'Memberships'],
  'Gifts & Donations':['Gifts', 'Charity', 'Religious'],
  'Other':            ['Other'],
};

export const COL = {
  DATE:         0,
  AMOUNT:       1,
  TYPE:         2,
  CATEGORY:     3,
  SUB_CATEGORY: 4,
  MERCHANT:     5,
  BANK_CARD:    6,
  PAYMENT_TYPE: 7,
  REMARK:       8,
  MESSAGE_ID:   9,
};
