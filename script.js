/**
 * ============================================================================
 * EXPENSE TRACKER PRO — FRONTEND LOGIC (script.js)
 * ============================================================================
 * This file replaces all `google.script.run.xxx()` calls with `fetch()`
 * calls to the Apps Script Web App API. Every other piece of logic —
 * chart rendering, tab switching, modals, filters — is unchanged from the
 * original Index.html <script> block.
 *
 * SETUP: Replace API_URL below with your deployed Apps Script Web App URL.
 * It must end in /exec (not /dev).
 * ============================================================================
 */

// ---------------------------------------------------------------------------
// SINGLE SOURCE OF TRUTH FOR THE BACKEND ENDPOINT
// ---------------------------------------------------------------------------
const API_URL = 'https://script.google.com/macros/s/AKfycbwjMrF8X58uafZ3CTSEwF9cMO_5A5iE2xaEmx6udmwm5GbRUJ0IQjf8RXg-UejNxzoy/exec';

/**
 * callAPI — the single function every part of this app uses to talk to
 * the backend. Replaces google.script.run entirely.
 *
 * Why text/plain instead of application/json?
 * Apps Script Web Apps do not support custom CORS headers or OPTIONS
 * preflight handling. Sending Content-Type: text/plain keeps the request
 * classified as a CORS "simple request", which skips the preflight and
 * avoids a CORS failure. Apps Script still parses the JSON body correctly
 * via JSON.parse(e.postData.contents) on the backend regardless of the
 * declared content type.
 *
 * @param {string} action  - matches a case in the backend's handleRequest()
 * @param {object} payload - arguments for that action
 * @returns {Promise<object>} parsed JSON response from the backend
 */
async function callAPI(action, payload = {}) {
    try {
        const response = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action, payload })
        });

        if (!response.ok) {
            throw new Error(`HTTP error ${response.status}`);
        }

        return await response.json();
    } catch (err) {
        console.error(`API call failed [${action}]:`, err);
        return { success: false, message: 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ។ សូមពិនិត្យអ៊ីនធឺណិត។' };
    }
}

let currentChart = null;
let compareChartInstance = null;
let monthlyChartInstance = null;

// ---------------------------------------------------------------------------
// INITIAL LOAD
// ---------------------------------------------------------------------------
window.onload = function () {
    const token = localStorage.getItem('exp_token');
    if (token) {
        document.getElementById('auth-section').classList.add('hidden');
        document.getElementById('dashboard-section').classList.remove('hidden');
        document.getElementById('bottom-nav').classList.remove('hidden');
        document.getElementById('user-greeting').innerText = `សួស្តី, ${localStorage.getItem('exp_name') || ''}`;
        loadDashboardData();
        checkWeekComparison();
    }
};

function showLoading(show) {
    document.getElementById('loading').style.display = show ? 'flex' : 'none';
}

// ---------------------------------------------------------------------------
// TAB SWITCHING (unchanged — pure UI logic, no backend calls)
// ---------------------------------------------------------------------------
function switchTab(tabId) {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
    document.getElementById(tabId).classList.remove('hidden');

    document.querySelectorAll('.nav-btn').forEach(el => {
        el.classList.remove('text-indigoNeon');
        el.classList.add('text-gray-500');
    });
    document.getElementById('nav-' + tabId).classList.remove('text-gray-500');
    document.getElementById('nav-' + tabId).classList.add('text-indigoNeon');

    if (tabId !== 'tab-menu') {
        closeMenuSub();
    }
    if (tabId === 'tab-home' || tabId === 'tab-rank') {
        loadDashboardData(true);
    }
}

function openMenuSub(subId) {
    document.getElementById('menu-main').classList.add('hidden');
    document.getElementById('menu-history').classList.add('hidden');
    document.getElementById('menu-monthly').classList.add('hidden');
    document.getElementById('menu-compare').classList.add('hidden');
    document.getElementById(subId).classList.remove('hidden');

    if (subId === 'menu-monthly') {
        if (!document.getElementById('report-month-input').value) {
            const now = new Date();
            const monthStr = String(now.getMonth() + 1).padStart(2, '0');
            document.getElementById('report-month-input').value = `${now.getFullYear()}-${monthStr}`;
        }
        loadMonthlyReport();
    }
}

function closeMenuSub() {
    document.getElementById('menu-history').classList.add('hidden');
    document.getElementById('menu-monthly').classList.add('hidden');
    document.getElementById('menu-compare').classList.add('hidden');
    document.getElementById('menu-main').classList.remove('hidden');
}

// ---------------------------------------------------------------------------
// AUTH — converted from google.script.run to callAPI()
// ---------------------------------------------------------------------------
let isLogin = true;
function toggleAuth() {
    isLogin = !isLogin;
    document.getElementById('login-form').classList.toggle('hidden');
    document.getElementById('register-form').classList.toggle('hidden');
    document.getElementById('auth-title').innerText = isLogin ? 'ចូលគណនី' : 'បង្កើតគណនីថ្មី';
}

async function handleRegister(e) {
    e.preventDefault();
    const name = document.getElementById('reg-name').value;
    const email = document.getElementById('reg-email').value;
    const password = document.getElementById('reg-pass').value;

    showLoading(true);
    // Was: google.script.run.withSuccessHandler(...).registerUser(n, m, p)
    const res = await callAPI('registerUser', { name, email, password });
    showLoading(false);

    alert(res.message);
    if (res.success) toggleAuth();
}

async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('log-email').value;
    const password = document.getElementById('log-pass').value;

    showLoading(true);
    // Was: google.script.run.withSuccessHandler(...).loginUser(m, p)
    const res = await callAPI('loginUser', { email, password });
    showLoading(false);

    if (res.success) {
        localStorage.setItem('exp_token', res.token);
        localStorage.setItem('exp_name', res.name);
        document.getElementById('auth-section').classList.add('hidden');
        document.getElementById('dashboard-section').classList.remove('hidden');
        document.getElementById('bottom-nav').classList.remove('hidden');
        document.getElementById('user-greeting').innerText = `សួស្តី, ${res.name}`;
        loadDashboardData();
        checkWeekComparison();
    } else {
        alert(res.message);
    }
}

async function logout() {
    const token = localStorage.getItem('exp_token');
    showLoading(true);
    // Was: google.script.run.withSuccessHandler(...).logoutUser(token)
    await callAPI('logoutUser', { token });
    showLoading(false);

    localStorage.removeItem('exp_token');
    localStorage.removeItem('exp_name');
    document.getElementById('dashboard-section').classList.add('hidden');
    document.getElementById('bottom-nav').classList.add('hidden');
    document.getElementById('auth-section').classList.remove('hidden');
    switchTab('tab-home');
}

// ---------------------------------------------------------------------------
// FILTER SYNC (unchanged — pure UI logic)
// ---------------------------------------------------------------------------
function syncFilters(source) {
    let val;
    if (source === 'rank') {
        val = document.getElementById('rank-filter').value;
        document.getElementById('history-filter').value = val;
    } else {
        val = document.getElementById('history-filter').value;
        document.getElementById('rank-filter').value = val;
    }

    const rankMonth = document.getElementById('rank-custom-month-input');
    const rankDate = document.getElementById('rank-custom-date-input');
    const histMonth = document.getElementById('history-custom-month-input');
    const histDate = document.getElementById('history-custom-date-input');

    rankMonth.classList.add('hidden');
    rankDate.classList.add('hidden');
    histMonth.classList.add('hidden');
    histDate.classList.add('hidden');

    const now = new Date();
    const monthStr = String(now.getMonth() + 1).padStart(2, '0');
    const dayStr = String(now.getDate()).padStart(2, '0');
    const defaultMonth = `${now.getFullYear()}-${monthStr}`;
    const defaultDate = `${now.getFullYear()}-${monthStr}-${dayStr}`;

    if (val === 'custom_month') {
        rankMonth.classList.remove('hidden');
        histMonth.classList.remove('hidden');
        if (!rankMonth.value) rankMonth.value = defaultMonth;
        histMonth.value = rankMonth.value;
    } else if (val === 'custom_date') {
        rankDate.classList.remove('hidden');
        histDate.classList.remove('hidden');
        if (!rankDate.value) rankDate.value = defaultDate;
        histDate.value = rankDate.value;
    }

    loadDashboardData();
}

function onCustomDateChange(source, type) {
    if (source === 'rank') {
        if (type === 'month') {
            document.getElementById('history-custom-month-input').value = document.getElementById('rank-custom-month-input').value;
        } else {
            document.getElementById('history-custom-date-input').value = document.getElementById('rank-custom-date-input').value;
        }
    } else {
        if (type === 'month') {
            document.getElementById('rank-custom-month-input').value = document.getElementById('history-custom-month-input').value;
        } else {
            document.getElementById('rank-custom-date-input').value = document.getElementById('history-custom-date-input').value;
        }
    }
    loadDashboardData();
}

// ---------------------------------------------------------------------------
// ADD EXPENSE — converted to callAPI()
// ---------------------------------------------------------------------------
async function submitExpense(e) {
    e.preventDefault();
    const token = localStorage.getItem('exp_token');
    const product = document.getElementById('exp-product').value;
    const category = document.getElementById('exp-category').value;
    const amount = document.getElementById('exp-amount').value;
    const note = document.getElementById('exp-note').value;

    document.getElementById('btn-submit').innerText = "កំពុងរក្សាទុក...";
    document.getElementById('btn-submit').disabled = true;

    // Was: google.script.run.withSuccessHandler(...).addExpense(token, prod, cat, amt, note)
    const res = await callAPI('addExpense', { token, product, category, amount, note });

    document.getElementById('btn-submit').innerText = "រក្សាទុកចំណាយ";
    document.getElementById('btn-submit').disabled = false;

    if (res.success) {
        document.getElementById('exp-product').value = '';
        document.getElementById('exp-amount').value = '';
        document.getElementById('exp-note').value = '';
        switchTab('tab-home');
        loadDashboardData(true);
    } else {
        alert(res.message);
        if (res.message && res.message.includes('Session')) logout();
    }
}

// ---------------------------------------------------------------------------
// MAIN DASHBOARD DATA LOAD — converted to callAPI()
// ---------------------------------------------------------------------------
async function loadDashboardData(isSilent = false) {
    const token = localStorage.getItem('exp_token');
    const filter = document.getElementById('rank-filter').value;
    const targetMonth = document.getElementById('rank-custom-month-input').value;
    const targetDate = document.getElementById('rank-custom-date-input').value;

    if (!isSilent) showLoading(true);

    // Was: google.script.run.withSuccessHandler(...).getUserDashboardData(token, filter, targetMonth, targetDate)
    const res = await callAPI('getUserDashboardData', {
        token,
        filterOption: filter,
        targetMonthStr: targetMonth,
        targetDateStr: targetDate
    });

    if (!isSilent) showLoading(false);

    if (res.success) {
        document.getElementById('stat-today').innerText = `$${res.stats.today.toFixed(2)}`;
        document.getElementById('stat-week').innerText = `$${res.stats.week.toFixed(2)}`;
        document.getElementById('stat-month').innerText = `$${res.stats.month.toFixed(2)}`;

        const totalStr = `$${res.totalFilteredAmount.toFixed(2)}`;
        document.getElementById('history-total-amount').innerText = totalStr;
        document.getElementById('rank-total-amount').innerText = totalStr;

        renderChart(res.chartData);

        const historyHtml = generateHistoryCards(res.history);
        document.getElementById('full-history-list').innerHTML = historyHtml;
        document.getElementById('recent-list').innerHTML = generateHistoryCards(res.history.slice(0, 5));
    } else {
        if (!isSilent) alert(res.message);
        if (res.message && res.message.includes('Session')) logout();
    }
}

function generateHistoryCards(dataList) {
    if (dataList.length === 0) return '<p class="py-6 text-center text-gray-500">មិនមានទិន្នន័យចំណាយទេ</p>';
    let html = '';
    dataList.forEach(item => {
        html += `
        <div class="bg-cardBg p-4 rounded-xl border border-slate-700/50 shadow-sm flex justify-between items-center">
            <div class="flex-1">
                <h4 class="text-white font-bold text-sm mb-1">${item.product}</h4>
                <p class="text-xs text-gray-400 mb-1">${item.date} • <span class="bg-slate-700 text-gray-300 px-1.5 py-0.5 rounded">${item.category}</span></p>
                ${item.note ? `<p class="text-xs text-gray-500 italic mt-1">${item.note}</p>` : ''}
            </div>
            <div class="text-red-400 font-bold text-base whitespace-nowrap pl-2">-$${item.amount.toFixed(2)}</div>
        </div>
        `;
    });
    return html;
}

function renderChart(data) {
    const ctx = document.getElementById('expenseChart').getContext('2d');
    const labels = Object.keys(data);
    const values = Object.values(data);

    if (currentChart) currentChart.destroy();

    if (labels.length === 0) {
        currentChart = new Chart(ctx, {
            type: 'doughnut',
            data: { labels: ['គ្មានទិន្នន័យ'], datasets: [{ data: [1], backgroundColor: ['#334155'], borderWidth: 0 }] },
            options: { plugins: { tooltip: { enabled: false }, legend: { display: false } }, cutout: '75%', responsive: true, maintainAspectRatio: false }
        });
        return;
    }

    const colors = ['#6366f1', '#a855f7', '#ec4899', '#14b8a6', '#f59e0b', '#3b82f6'];
    currentChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{ data: values, backgroundColor: colors.slice(0, labels.length), borderWidth: 2, borderColor: '#1e293b' }]
        },
        options: {
            responsive: true, maintainAspectRatio: false, cutout: '70%',
            plugins: {
                legend: { position: 'bottom', labels: { color: '#e2e8f0', font: { family: 'Kantumruy Pro' }, padding: 15 } },
                tooltip: { callbacks: { label: function (context) { return ' $' + context.raw.toFixed(2); } } }
            }
        }
    });
}

// ---------------------------------------------------------------------------
// CUSTOM COMPARISON — converted to callAPI()
// ---------------------------------------------------------------------------
const compLblMap = {
    'today': 'ថ្ងៃនេះ', 'yesterday': 'ម្សិលមិញ', 'week': 'សប្តាហ៍នេះ', 'last_week': 'សប្តាហ៍មុន',
    'month': 'ខែនេះ', 'last_month': 'ខែមុន', 'custom_month': 'ខែជ្រើសរើស', 'custom_date': 'ថ្ងៃជ្រើសរើស'
};

function onCompareFilterChange(id) {
    const val = document.getElementById(`comp-filter-${id}`).value;
    const monthInput = document.getElementById(`comp-month-${id}`);
    const dateInput = document.getElementById(`comp-date-${id}`);

    monthInput.classList.add('hidden');
    dateInput.classList.add('hidden');

    if (val === 'custom_month') {
        monthInput.classList.remove('hidden');
    } else if (val === 'custom_date') {
        dateInput.classList.remove('hidden');
    }
}

async function fetchComparison() {
    const token = localStorage.getItem('exp_token');
    const p1 = document.getElementById('comp-filter-1').value;
    const p2 = document.getElementById('comp-filter-2').value;

    const m1 = document.getElementById('comp-month-1').value;
    const d1 = document.getElementById('comp-date-1').value;
    const c1 = p1 === 'custom_month' ? m1 : (p1 === 'custom_date' ? d1 : null);

    const m2 = document.getElementById('comp-month-2').value;
    const d2 = document.getElementById('comp-date-2').value;
    const c2 = p2 === 'custom_month' ? m2 : (p2 === 'custom_date' ? d2 : null);

    showLoading(true);
    // Was: google.script.run.withSuccessHandler(...).getComparisonData(token, p1, p2, c1, c2)
    const res = await callAPI('getComparisonData', {
        token, period1: p1, period2: p2, customVal1: c1, customVal2: c2
    });
    showLoading(false);

    if (res.success) {
        document.getElementById('compare-summary-container').classList.remove('hidden');
        document.getElementById('compare-chart-container').classList.remove('hidden');
        renderCompareSummary(p1, p2, res.val1, res.val2);
        renderCompareChart(p1, p2, res.val1, res.val2);
    } else {
        alert('មានបញ្ហាក្នុងការទាញទិន្នន័យប្រៀបធៀប។');
    }
}

function renderCompareSummary(label1, label2, val1, val2) {
    document.getElementById('compare-label-1').innerText = compLblMap[label1] || 'រយៈពេលទី ១';
    document.getElementById('compare-label-2').innerText = compLblMap[label2] || 'រយៈពេលទី ២';
    document.getElementById('compare-val-1-text').innerText = `$${val1.toFixed(2)}`;
    document.getElementById('compare-val-2-text').innerText = `$${val2.toFixed(2)}`;

    const diff = val2 - val1;
    const badge = document.getElementById('compare-diff-badge');
    const icon = document.getElementById('compare-diff-icon');
    const text = document.getElementById('compare-diff-text');

    let pct = 0;
    if (val1 > 0) {
        pct = (diff / val1) * 100;
    } else if (val2 > 0) {
        pct = 100;
    }

    if (diff > 0) {
        badge.className = 'flex items-center justify-center gap-2 rounded-xl py-3 px-4 bg-red-500/15 border border-red-500/30';
        icon.setAttribute('class', 'w-5 h-5 text-red-400');
        icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h10v10M7 17L17 7"></path>';
        text.className = 'font-bold text-sm text-red-400';
        text.innerText = `ចាយច្រើនជាង $${Math.abs(diff).toFixed(2)} (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
    } else if (diff < 0) {
        badge.className = 'flex items-center justify-center gap-2 rounded-xl py-3 px-4 bg-emerald-500/15 border border-emerald-500/30';
        icon.setAttribute('class', 'w-5 h-5 text-emerald-400');
        icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17H7V7m10 10L7 17"></path>';
        text.className = 'font-bold text-sm text-emerald-400';
        text.innerText = `ចាយតិចជាង $${Math.abs(diff).toFixed(2)} (${pct.toFixed(1)}%)`;
    } else {
        badge.className = 'flex items-center justify-center gap-2 rounded-xl py-3 px-4 bg-slate-700/50 border border-slate-600';
        icon.setAttribute('class', 'w-5 h-5 text-gray-400');
        icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 12h14"></path>';
        text.className = 'font-bold text-sm text-gray-300';
        text.innerText = 'ចាយស្មើគ្នា';
    }
}

function renderCompareChart(label1, label2, val1, val2) {
    const ctx = document.getElementById('compareChart').getContext('2d');
    if (compareChartInstance) compareChartInstance.destroy();

    compareChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['ការប្រៀបធៀបចំណាយ'],
            datasets: [
                { label: compLblMap[label1] || 'រយៈពេលទី ១', data: [val1], backgroundColor: 'rgba(148, 163, 184, 0.7)', borderRadius: 4 },
                { label: compLblMap[label2] || 'រយៈពេលទី ២', data: [val2], backgroundColor: 'rgba(99, 102, 241, 0.85)', borderRadius: 4 }
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom', labels: { color: '#e2e8f0', font: { family: 'Kantumruy Pro', size: 12 }, boxWidth: 12 } },
                tooltip: { callbacks: { label: function (context) { return context.dataset.label + ': $' + context.raw.toFixed(2); } } }
            },
            scales: {
                x: { ticks: { color: '#cbd5e1', font: { family: 'Kantumruy Pro', size: 11 } }, grid: { display: false } },
                y: { ticks: { color: '#cbd5e1', size: 10 }, grid: { color: '#334155', borderDash: [2, 4] } }
            }
        }
    });
}

// ---------------------------------------------------------------------------
// MONTHLY REPORT — converted to callAPI()
// ---------------------------------------------------------------------------
async function loadMonthlyReport() {
    const token = localStorage.getItem('exp_token');
    const monthStr = document.getElementById('report-month-input').value;
    if (!monthStr) return;

    showLoading(true);
    // Was: google.script.run.withSuccessHandler(...).getMonthlyReport(token, monthStr)
    const res = await callAPI('getMonthlyReport', { token, targetMonthStr: monthStr });
    showLoading(false);

    if (res.success) {
        document.getElementById('monthly-total-amount').innerText = `$${res.monthTotal.toFixed(2)}`;

        const topBox = document.getElementById('monthly-top-day-box');
        if (res.topDay) {
            topBox.classList.remove('hidden');
            document.getElementById('monthly-top-day-text').innerText = `${res.topDay} — ចំណាយ $${res.topDayAmount.toFixed(2)}`;
        } else {
            topBox.classList.add('hidden');
        }

        renderMonthlyChart(res.dailyList, res.topDay);
        renderMonthlyCategoryList(res.categoryList);
        renderMonthlyProductList(res.productList);
    } else {
        alert(res.message || 'មិនអាចទាញយករបាយការណ៍បានទេ');
        if (res.message && res.message.includes('Session')) logout();
    }
}

function renderMonthlyChart(dailyList, topDayLabel) {
    const ctx = document.getElementById('monthlyChart').getContext('2d');
    if (monthlyChartInstance) monthlyChartInstance.destroy();

    if (!dailyList || dailyList.length === 0) {
        monthlyChartInstance = new Chart(ctx, {
            type: 'bar',
            data: { labels: ['គ្មានទិន្នន័យ'], datasets: [{ data: [0], backgroundColor: ['#334155'] }] },
            options: { plugins: { legend: { display: false } }, responsive: true, maintainAspectRatio: false }
        });
        return;
    }

    const labels = dailyList.map(d => d.day);
    const values = dailyList.map(d => d.amount);
    const barColors = dailyList.map(d => d.label === topDayLabel ? '#f59e0b' : '#6366f1');

    monthlyChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{ label: 'ចំណាយ', data: values, backgroundColor: barColors, borderRadius: 4 }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: function (context) { return '$' + context.raw.toFixed(2); } } }
            },
            scales: {
                x: { ticks: { color: '#cbd5e1', font: { size: 10 } }, grid: { display: false } },
                y: { ticks: { color: '#cbd5e1', font: { size: 10 } }, grid: { color: '#334155', borderDash: [2, 4] } }
            }
        }
    });
}

function renderMonthlyCategoryList(categoryList) {
    const el = document.getElementById('monthly-category-list');
    if (!categoryList || categoryList.length === 0) {
        el.innerHTML = '<p class="py-3 text-center text-gray-500 text-sm">មិនមានទិន្នន័យទេ</p>';
        return;
    }
    let html = '';
    categoryList.forEach(item => {
        html += `
        <div class="bg-cardBg p-3 rounded-xl flex justify-between items-center">
            <span class="text-gray-300 text-sm">${item.name}</span>
            <span class="text-white font-bold text-sm">$${item.amount.toFixed(2)}</span>
        </div>`;
    });
    el.innerHTML = html;
}

function renderMonthlyProductList(productList) {
    const el = document.getElementById('monthly-product-list');
    if (!productList || productList.length === 0) {
        el.innerHTML = '<p class="py-3 text-center text-gray-500 text-sm">មិនមានទិន្នន័យទេ</p>';
        return;
    }
    let html = '';
    productList.forEach((item, idx) => {
        html += `
        <div class="bg-cardBg p-3 rounded-xl flex justify-between items-center border border-slate-700/50">
            <div class="flex items-center gap-3">
                <span class="text-indigoNeon font-bold text-xs w-5">${idx + 1}</span>
                <span class="text-gray-300 text-sm">${item.name}</span>
            </div>
            <span class="text-red-400 font-bold text-sm">$${item.amount.toFixed(2)}</span>
        </div>`;
    });
    el.innerHTML = html;
}

// ---------------------------------------------------------------------------
// WEEKLY COMPARISON POPUP — converted to callAPI()
// ---------------------------------------------------------------------------
async function checkWeekComparison() {
    const now = new Date();
    const dayOfWeek = now.getDay();

    if (dayOfWeek !== 1 && dayOfWeek !== 2) return;

    const token = localStorage.getItem('exp_token');
    if (!token) return;

    // Was: google.script.run.withSuccessHandler(...).getWeekComparisonPopup(token)
    const res = await callAPI('getWeekComparisonPopup', { token });
    if (!res.success) return;

    const shownKey = 'week_compare_shown_' + res.weekId;
    if (localStorage.getItem(shownKey)) return;

    showWeekCompareModal(res);
    localStorage.setItem(shownKey, '1');
}

function showWeekCompareModal(res) {
    const diff = res.diff;
    const iconWrap = document.getElementById('week-compare-icon');
    const iconSvg = document.getElementById('week-compare-icon-svg');
    const title = document.getElementById('week-compare-title');
    const msg = document.getElementById('week-compare-message');

    document.getElementById('week-compare-old').innerText = `$${res.oldWeekTotal.toFixed(2)}`;
    document.getElementById('week-compare-new').innerText = `$${res.endedWeekTotal.toFixed(2)}`;

    if (diff <= 0) {
        iconWrap.className = 'w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 bg-emerald-500/20 text-emerald-400';
        iconSvg.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path>';
        title.innerText = 'អបអរសាទរ! 🎉';
        msg.innerText = `អ្នកបានចំណាយតិចជាងសប្តាហ៍មុន ចំនួន $${Math.abs(diff).toFixed(2)}`;
    } else {
        iconWrap.className = 'w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 bg-red-500/20 text-red-400';
        iconSvg.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v3.75m0 3.75h.007v.008H12v-.008zM21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>';
        title.innerText = 'ប្រយ័ត្ន!';
        msg.innerText = `អ្នកបានចំណាយលើសសប្តាហ៍មុន ចំនួន $${diff.toFixed(2)}`;
    }

    document.getElementById('week-compare-modal').classList.remove('hidden');
}

function closeWeekCompareModal() {
    document.getElementById('week-compare-modal').classList.add('hidden');
}