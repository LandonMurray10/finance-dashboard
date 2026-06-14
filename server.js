require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { Configuration, PlaidApi, PlaidEnvironments, Products, CountryCode } = require('plaid');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const TOKENS_FILE = path.join(__dirname, 'access_tokens.json');

function loadTokens() {
  if (!fs.existsSync(TOKENS_FILE)) return [];
  return JSON.parse(fs.readFileSync(TOKENS_FILE, 'utf8'));
}

function saveTokens(tokens) {
  fs.writeFileSync(TOKENS_FILE, JSON.stringify(tokens, null, 2));
}

const configuration = new Configuration({
  basePath: PlaidEnvironments[process.env.PLAID_ENV || 'sandbox'],
  baseOptions: {
    headers: {
      'PLAID-CLIENT-ID': process.env.PLAID_CLIENT_ID,
      'PLAID-SECRET': process.env.PLAID_SECRET,
    },
  },
});

const plaidClient = new PlaidApi(configuration);

// Create a Link token for the frontend to initialize Plaid Link
app.post('/api/create_link_token', async (req, res) => {
  try {
    const response = await plaidClient.linkTokenCreate({
      user: { client_user_id: 'local-user' },
      client_name: 'Finance Dashboard',
      products: [Products.Transactions],
      country_codes: [CountryCode.Us],
      language: 'en',
      redirect_uri: 'https://landonmurray10.github.io/finance-dashboard/oauth.html',
    });
    res.json({ link_token: response.data.link_token });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to create link token' });
  }
});

// Exchange a public token for an access token and store it server-side
app.post('/api/exchange_public_token', async (req, res) => {
  try {
    const { public_token, institution_name } = req.body;
    const response = await plaidClient.itemPublicTokenExchange({ public_token });
    const tokens = loadTokens();
    tokens.push({
      item_id: response.data.item_id,
      access_token: response.data.access_token,
      institution_name: institution_name || 'Unknown Institution',
      added_at: new Date().toISOString(),
    });
    saveTokens(tokens);
    res.json({ success: true, item_id: response.data.item_id, institution_name });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to exchange public token' });
  }
});

// List linked institutions (no access tokens sent to client)
app.get('/api/items', (req, res) => {
  const tokens = loadTokens();
  res.json(tokens.map(t => ({ item_id: t.item_id, institution_name: t.institution_name, added_at: t.added_at })));
});

// Remove a linked item
app.delete('/api/items/:item_id', async (req, res) => {
  try {
    const tokens = loadTokens();
    const idx = tokens.findIndex(t => t.item_id === req.params.item_id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    const [removed] = tokens.splice(idx, 1);
    saveTokens(tokens);
    try {
      await plaidClient.itemRemove({ access_token: removed.access_token });
    } catch (e) {
      console.warn('Plaid item removal failed (continuing):', e.response?.data || e.message);
    }
    res.json({ success: true });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to remove item' });
  }
});

// Fetch transactions across all linked institutions for a date range
app.get('/api/transactions', async (req, res) => {
  try {
    const { start_date, end_date } = req.query;
    const tokens = loadTokens();
    let all = [];

    for (const item of tokens) {
      let offset = 0;
      let total = Infinity;
      while (offset < total) {
        const response = await plaidClient.transactionsGet({
          access_token: item.access_token,
          start_date,
          end_date,
          options: { offset },
        });
        total = response.data.total_transactions;
        offset += response.data.transactions.length;
        const txns = response.data.transactions.map(t => ({
          transaction_id: t.transaction_id,
          account_id: t.account_id,
          institution_name: item.institution_name,
          name: t.name,
          merchant_name: t.merchant_name,
          amount: t.amount,
          date: t.date,
          pending: t.pending,
          plaid_category: t.personal_finance_category?.primary || (t.category ? t.category[0] : 'Other'),
        }));
        all = all.concat(txns);
        if (response.data.transactions.length === 0) break;
      }
    }

    res.json({ transactions: all });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

// Fetch account balances across all linked institutions
app.get('/api/accounts', async (req, res) => {
  try {
    const tokens = loadTokens();
    let allAccounts = [];
    for (const item of tokens) {
      const response = await plaidClient.accountsBalanceGet({ access_token: item.access_token });
      const accounts = response.data.accounts.map(a => ({
        account_id: a.account_id,
        institution_name: item.institution_name,
        name: a.name,
        official_name: a.official_name,
        type: a.type,
        subtype: a.subtype,
        balances: a.balances,
      }));
      allAccounts = allAccounts.concat(accounts);
    }
    res.json({ accounts: allAccounts });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch accounts' });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Finance dashboard server running on http://localhost:${PORT}`));
