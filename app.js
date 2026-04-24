/* ============================================
   StellarScope — Application Logic
   Horizon Testnet API Integration
   ============================================ */

const HORIZON_BASE = 'https://horizon-testnet.stellar.org';

// --- DOM References ---
const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');
const searchLoader = document.getElementById('searchLoader');
const errorBanner = document.getElementById('errorBanner');
const errorMessage = document.getElementById('errorMessage');
const resultsContainer = document.getElementById('results');
const accountSection = document.getElementById('accountSection');
const txDetailSection = document.getElementById('txDetailSection');
const recentTxSection = document.getElementById('recentTxSection');

// --- Example Data ---
const EXAMPLE_ACCOUNT = 'GAIH3ULLFQ4DGSECF2AR555KZ4KNDGEKN4AFI4SU2M7B43MGK3QJZNSR';
const EXAMPLE_TX = ''; // Will be filled from account transactions

// --- Event Listeners ---
searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleSearch();
});

// --- Utility Functions ---

/**
 * Detect if input is a transaction hash or account ID
 */
function detectInputType(input) {
    const trimmed = input.trim();

    // Stellar account IDs start with G and are 56 chars
    if (/^G[A-Z2-7]{55}$/.test(trimmed)) {
        return 'account';
    }

    // Transaction hashes are 64 hex characters
    if (/^[a-f0-9]{64}$/i.test(trimmed)) {
        return 'transaction';
    }

    return null;
}

/**
 * Format large numbers with commas
 */
function formatNumber(numStr) {
    const parts = numStr.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    // Trim trailing zeros after decimal
    if (parts[1]) {
        parts[1] = parts[1].replace(/0+$/, '');
        if (parts[1] === '') return parts[0];
    }
    return parts.join('.');
}

/**
 * Truncate hash for display
 */
function truncateHash(hash, start = 8, end = 8) {
    if (!hash || hash.length <= start + end + 3) return hash;
    return `${hash.slice(0, start)}…${hash.slice(-end)}`;
}

/**
 * Format ISO date string
 */
function formatDate(isoString) {
    const d = new Date(isoString);
    return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

/**
 * Convert stroops to XLM (1 XLM = 10,000,000 stroops)
 */
function stroopsToXLM(stroops) {
    return (parseInt(stroops, 10) / 10_000_000).toFixed(7);
}

/**
 * Copy text to clipboard
 */
function copyText(elementId) {
    const text = document.getElementById(elementId).textContent;
    navigator.clipboard.writeText(text).then(() => {
        // Brief visual feedback
        const btn = document.getElementById(elementId).closest('.account-id-row')?.querySelector('.copy-btn');
        if (btn) {
            btn.style.color = 'var(--success)';
            btn.style.borderColor = 'var(--success)';
            setTimeout(() => {
                btn.style.color = '';
                btn.style.borderColor = '';
            }, 1200);
        }
    });
}

// --- Error Handling ---

function showError(msg) {
    errorMessage.textContent = msg;
    errorBanner.classList.remove('hidden');
    // Auto-hide after 8 seconds
    setTimeout(() => hideError(), 8000);
}

function hideError() {
    errorBanner.classList.add('hidden');
}

// --- Loading State ---

function setLoading(isLoading) {
    if (isLoading) {
        searchBtn.classList.add('search-bar__btn--loading');
        searchBtn.disabled = true;
        searchInput.disabled = true;
    } else {
        searchBtn.classList.remove('search-bar__btn--loading');
        searchBtn.disabled = false;
        searchInput.disabled = false;
    }
}

// --- API Functions ---

/**
 * Fetch account details from Horizon
 */
async function fetchAccount(accountId) {
    const res = await fetch(`${HORIZON_BASE}/accounts/${accountId}`);
    if (!res.ok) {
        if (res.status === 404) throw new Error('Account not found. Make sure this is a valid Stellar Testnet account.');
        throw new Error(`Horizon API error: ${res.status} ${res.statusText}`);
    }
    return res.json();
}

/**
 * Fetch last N transactions for an account
 */
async function fetchAccountTransactions(accountId, limit = 5) {
    const res = await fetch(`${HORIZON_BASE}/accounts/${accountId}/transactions?order=desc&limit=${limit}`);
    if (!res.ok) throw new Error(`Failed to fetch transactions: ${res.status}`);
    const data = await res.json();
    return data._embedded?.records || [];
}

/**
 * Fetch a single transaction by hash
 */
async function fetchTransaction(txHash) {
    const res = await fetch(`${HORIZON_BASE}/transactions/${txHash}`);
    if (!res.ok) {
        if (res.status === 404) throw new Error('Transaction not found. Check the hash or ensure it exists on Testnet.');
        throw new Error(`Horizon API error: ${res.status} ${res.statusText}`);
    }
    return res.json();
}

// --- Render Functions ---

/**
 * Render account overview and balances
 */
function renderAccount(account) {
    accountSection.classList.remove('hidden');
    txDetailSection.classList.add('hidden');

    // Account ID
    document.getElementById('accountId').textContent = account.account_id;
    document.getElementById('sequenceNum').textContent = account.sequence;

    // Account type badge
    const typeEl = document.getElementById('accountType');
    const subentryCount = account.subentry_count || 0;
    typeEl.textContent = subentryCount > 10 ? 'Active' : subentryCount > 0 ? 'Basic' : 'Minimal';

    // Balances
    const balancesGrid = document.getElementById('balancesGrid');
    balancesGrid.innerHTML = '';

    account.balances.forEach((bal) => {
        const assetName = bal.asset_type === 'native' ? 'XLM' : (bal.asset_code || 'Unknown');
        const issuer = bal.asset_type === 'native' ? 'Native Asset' : (bal.asset_issuer ? truncateHash(bal.asset_issuer, 6, 6) : '');

        const card = document.createElement('div');
        card.className = 'balance-card';
        card.innerHTML = `
            <div class="balance-card__asset">${escapeHtml(assetName)}</div>
            <div class="balance-card__amount">${formatNumber(bal.balance)}</div>
            ${issuer ? `<div class="balance-card__issuer">${escapeHtml(issuer)}</div>` : ''}
        `;
        balancesGrid.appendChild(card);
    });
}

/**
 * Render list of recent transactions
 */
function renderTransactions(transactions) {
    recentTxSection.classList.remove('hidden');

    const tbody = document.getElementById('txTableBody');
    tbody.innerHTML = '';

    document.getElementById('txCount').textContent = `${transactions.length} transaction${transactions.length !== 1 ? 's' : ''}`;

    transactions.forEach((tx) => {
        const row = document.createElement('tr');
        const isSuccess = tx.successful;
        const fee = stroopsToXLM(tx.fee_charged);

        row.innerHTML = `
            <td>
                <a class="tx-hash-link" href="javascript:void(0)" onclick="searchByHash('${escapeHtml(tx.hash)}')" title="${escapeHtml(tx.hash)}">
                    ${truncateHash(tx.hash, 6, 6)}
                </a>
            </td>
            <td class="tx-time">${formatDate(tx.created_at)}</td>
            <td class="tx-fee">${fee} XLM</td>
            <td class="tx-ops">${tx.operation_count}</td>
            <td>
                <span class="status-pill ${isSuccess ? 'status-pill--success' : 'status-pill--failed'}">
                    ${isSuccess ? '✓ Success' : '✗ Failed'}
                </span>
            </td>
        `;
        tbody.appendChild(row);
    });
}

/**
 * Render single transaction detail view
 */
function renderTransactionDetail(tx) {
    txDetailSection.classList.remove('hidden');
    accountSection.classList.add('hidden');
    recentTxSection.classList.add('hidden');

    const isSuccess = tx.successful;
    const statusEl = document.getElementById('txStatus');
    statusEl.textContent = isSuccess ? 'Success' : 'Failed';
    statusEl.className = `card__badge ${isSuccess ? 'card__badge--success' : 'card__badge--fail'}`;

    const grid = document.getElementById('txDetailGrid');
    const fee = stroopsToXLM(tx.fee_charged);
    const maxFee = stroopsToXLM(tx.max_fee);

    const sourceLink = `<a href="javascript:void(0)" onclick="searchByAccount('${escapeHtml(tx.source_account)}')">${truncateHash(tx.source_account, 8, 8)}</a>`;

    const rows = [
        { label: 'Transaction Hash', value: tx.hash },
        { label: 'Ledger', value: tx.ledger },
        { label: 'Created At', value: formatDate(tx.created_at) },
        { label: 'Source Account', value: sourceLink, isHtml: true },
        { label: 'Fee Charged', value: `${fee} XLM` },
        { label: 'Max Fee', value: `${maxFee} XLM` },
        { label: 'Operations', value: tx.operation_count },
        { label: 'Memo Type', value: tx.memo_type || 'none' },
        { label: 'Memo', value: tx.memo || '—' },
    ];

    grid.innerHTML = rows.map(r => `
        <div class="tx-detail-row">
            <span class="tx-detail-row__label">${r.label}</span>
            <span class="tx-detail-row__value">${r.isHtml ? r.value : escapeHtml(String(r.value))}</span>
        </div>
    `).join('');
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(str) {
    const div = document.createElement('div');
    div.appendChild(document.createTextNode(str));
    return div.innerHTML;
}

// --- Main Search Handler ---

async function handleSearch() {
    const query = searchInput.value.trim();

    if (!query) {
        showError('Please enter a Stellar account ID or transaction hash.');
        return;
    }

    const type = detectInputType(query);

    if (!type) {
        showError('Invalid input. Enter a valid Stellar account ID (starts with G, 56 chars) or transaction hash (64 hex chars).');
        return;
    }

    hideError();
    setLoading(true);

    // Reset all sections
    resultsContainer.classList.add('hidden');
    accountSection.classList.add('hidden');
    txDetailSection.classList.add('hidden');
    recentTxSection.classList.add('hidden');

    try {
        if (type === 'account') {
            // Fetch account and transactions in parallel
            const [account, transactions] = await Promise.all([
                fetchAccount(query),
                fetchAccountTransactions(query),
            ]);

            resultsContainer.classList.remove('hidden');
            renderAccount(account);
            if (transactions.length > 0) {
                renderTransactions(transactions);
            }
        } else {
            // Transaction hash lookup
            const tx = await fetchTransaction(query);
            resultsContainer.classList.remove('hidden');
            renderTransactionDetail(tx);
        }
    } catch (err) {
        if (err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
            showError('Network error. Please check your internet connection and try again.');
        } else {
            showError(err.message);
        }
    } finally {
        setLoading(false);
    }
}

// --- Helper Navigation ---

function searchByHash(hash) {
    searchInput.value = hash;
    handleSearch();
}

function searchByAccount(accountId) {
    searchInput.value = accountId;
    handleSearch();
}

async function fillExample(type) {
    if (type === 'account') {
        searchInput.value = EXAMPLE_ACCOUNT;
        searchInput.focus();
    } else {
        // Fetch a real recent transaction hash from the testnet
        try {
            searchInput.value = 'Fetching latest tx…';
            searchInput.disabled = true;
            const res = await fetch(`${HORIZON_BASE}/transactions?order=desc&limit=1`);
            const data = await res.json();
            const hash = data._embedded?.records?.[0]?.hash;
            if (hash) {
                searchInput.value = hash;
            } else {
                searchInput.value = '';
                showError('Could not fetch an example transaction. Try searching an account first.');
            }
        } catch {
            searchInput.value = '';
            showError('Network error fetching example transaction.');
        } finally {
            searchInput.disabled = false;
            searchInput.focus();
        }
    }
}

// --- Initialize ---
console.log('%c🔭 StellarScope loaded', 'color: #7C6BFF; font-size: 14px; font-weight: bold;');
