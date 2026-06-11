/**
 * OpenHAB Humidity Dashboard - Core Logic
 */

// --- Default Configuration ---
const DEFAULT_CONFIG = {
  mode: 'demo', // 'demo' or 'live'
  url: 'http://localhost:8080',
  token: '',
  item: '',
  persistence: '',
  refreshInterval: 300000 // 5 minutes
};

// --- Application State ---
let config = { ...DEFAULT_CONFIG };
let currentData = []; // [{ time: Date, value: number }]
let availableItems = []; // For OpenHAB items list
let refreshTimer = null;
let activeHours = 24; // Timeframe in hours (2, 6, 24, 168)

// --- DOM Elements ---
const htmlEl = document.documentElement;
const themeToggleBtn = document.getElementById('theme-toggle-btn');
const openSettingsBtn = document.getElementById('open-settings-btn');
const closeSettingsBtn = document.getElementById('close-settings-btn');
const settingsDrawerEl = document.getElementById('settings-drawer-el');
const settingsOverlayEl = document.getElementById('settings-overlay-el');
const settingsForm = document.getElementById('settings-form');
const configModeSelect = document.getElementById('config-mode');
const configUrlInput = document.getElementById('config-url');
const configTokenInput = document.getElementById('config-token');
const configItemSelect = document.getElementById('config-item');
const configPersistenceInput = document.getElementById('config-persistence');
const configRefreshSelect = document.getElementById('config-refresh');
const refreshItemsBtn = document.getElementById('refresh-items-btn');
const connectionStatusEl = document.getElementById('connection-status');
const corsWarningEl = document.getElementById('cors-warning');
const openhabConfiguredUrlEl = document.querySelector('.openhab-configured-url');
const chartItemLabelEl = document.getElementById('chart-item-label');
const chartTimeframeDescEl = document.getElementById('chart-timeframe-description');
const chartLoadingOverlay = document.getElementById('chart-loading-overlay');
const svgChart = document.getElementById('humidity-svg-chart');
const chartTooltipEl = document.getElementById('chart-tooltip-el');
const toggleTableBtn = document.getElementById('toggle-table-btn');
const dataTableSection = document.getElementById('data-table-section');
const dataPointsTbody = document.getElementById('data-points-tbody');

// KPI elements
const kpiCurrentEl = document.getElementById('kpi-current');
const kpiMaxEl = document.getElementById('kpi-max');
const kpiMinEl = document.getElementById('kpi-min');
const kpiAvgEl = document.getElementById('kpi-avg');
const kpiTrendEl = document.getElementById('kpi-trend');

// Diagnostics elements
const diagnosticsPanel = document.getElementById('diagnostics-panel');
const diagUrlEl = document.getElementById('diag-url');
const diagStatusEl = document.getElementById('diag-status');
const diagCountEl = document.getElementById('diag-count');
const diagResponseEl = document.getElementById('diag-response');

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
  loadTheme();
  loadConfig();
  initEventListeners();
  applyConfigVisibility();
  
  // Initial data pull
  updateDashboard();
  
  // Set up auto-refresh
  setupAutoRefresh();
});

// --- Theme Management ---
function loadTheme() {
  const savedTheme = localStorage.getItem('openhab_dashboard_theme');
  if (savedTheme) {
    htmlEl.setAttribute('data-theme', savedTheme);
  } else {
    // Default to system preference
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    htmlEl.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  }
}

themeToggleBtn.addEventListener('click', () => {
  const currentTheme = htmlEl.getAttribute('data-theme') || 'dark';
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  htmlEl.setAttribute('data-theme', newTheme);
  localStorage.setItem('openhab_dashboard_theme', newTheme);
});

// React to OS theme changes if user hasn't pinned a theme
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  if (!localStorage.getItem('openhab_dashboard_theme')) {
    htmlEl.setAttribute('data-theme', e.matches ? 'dark' : 'light');
  }
});

// --- Configuration Management ---
function loadConfig() {
  const savedConfig = localStorage.getItem('openhab_humidity_settings');
  if (savedConfig) {
    try {
      config = { ...DEFAULT_CONFIG, ...JSON.parse(savedConfig) };
    } catch (e) {
      console.error('Error parsing saved config, using defaults', e);
      config = { ...DEFAULT_CONFIG };
    }
  }
  
  // Populate form fields
  configModeSelect.value = config.mode;
  configUrlInput.value = config.url;
  configTokenInput.value = config.token;
  configPersistenceInput.value = config.persistence;
  configRefreshSelect.value = config.refreshInterval;
  
  // Put a placeholder in the item dropdown
  configItemSelect.innerHTML = `<option value="${config.item}">${config.item || '-- Select Item --'}</option>`;
}

function saveConfig(e) {
  if (e) e.preventDefault();
  
  config.mode = configModeSelect.value;
  config.url = configUrlInput.value.replace(/\/+$/, ''); // Strip trailing slashes
  config.token = configTokenInput.value;
  config.item = configItemSelect.value;
  config.persistence = configPersistenceInput.value;
  config.refreshInterval = parseInt(configRefreshSelect.value, 10);
  
  localStorage.setItem('openhab_humidity_settings', JSON.stringify(config));
  
  // Close drawer
  toggleSettingsDrawer(false);
  
  // Re-apply visibility and refresh dashboard
  applyConfigVisibility();
  updateDashboard();
  setupAutoRefresh();
}

function applyConfigVisibility() {
  const liveFields = document.querySelectorAll('.live-only-field');
  if (config.mode === 'live') {
    liveFields.forEach(f => f.style.display = 'flex');
    if (availableItems.length === 0 && config.url) {
      // Proactively fetch items if we haven't loaded them yet
      fetchOpenHABItems();
    }
  } else {
    liveFields.forEach(f => f.style.display = 'none');
    corsWarningEl.style.display = 'none';
  }
}

// --- Drawer Navigation ---
function toggleSettingsDrawer(open) {
  if (open) {
    settingsDrawerEl.classList.add('open');
    settingsOverlayEl.classList.add('open');
    settingsDrawerEl.setAttribute('aria-hidden', 'false');
    openSettingsBtn.setAttribute('aria-expanded', 'true');
    
    // If we've switched to live and have items, pre-populate dropdown
    if (config.mode === 'live' && availableItems.length === 0) {
      fetchOpenHABItems();
    }
  } else {
    settingsDrawerEl.classList.remove('open');
    settingsOverlayEl.classList.remove('open');
    settingsDrawerEl.setAttribute('aria-hidden', 'true');
    openSettingsBtn.setAttribute('aria-expanded', 'false');
  }
}

// --- Event Listeners ---
function initEventListeners() {
  openSettingsBtn.addEventListener('click', () => toggleSettingsDrawer(true));
  closeSettingsBtn.addEventListener('click', () => toggleSettingsDrawer(false));
  settingsOverlayEl.addEventListener('click', () => toggleSettingsDrawer(false));
  settingsForm.addEventListener('submit', saveConfig);
  
  configModeSelect.addEventListener('change', () => {
    // Temp visibility swap when user is editing form
    const mode = configModeSelect.value;
    const liveFields = document.querySelectorAll('.live-only-field');
    liveFields.forEach(f => f.style.display = mode === 'live' ? 'flex' : 'none');
  });
  
  refreshItemsBtn.addEventListener('click', fetchOpenHABItems);
  
  // Timeframe Buttons
  const timeBtns = document.querySelectorAll('.time-btn');
  timeBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      timeBtns.forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      activeHours = parseInt(e.target.getAttribute('data-hours'), 10);
      updateDashboard();
    });
  });
  
  // Table Toggle Button
  toggleTableBtn.addEventListener('click', () => {
    const isHidden = dataTableSection.classList.contains('sr-only');
    if (isHidden) {
      dataTableSection.classList.remove('sr-only');
      toggleTableBtn.setAttribute('aria-expanded', 'true');
      toggleTableBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px; height:16px;">
          <path d="M18 6 6 18M6 6l12 12"/>
        </svg>
        Hide Data Table
      `;
      // Scroll to table smoothly
      dataTableSection.scrollIntoView({ behavior: 'smooth' });
    } else {
      dataTableSection.classList.add('sr-only');
      toggleTableBtn.setAttribute('aria-expanded', 'false');
      toggleTableBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px; height:16px;">
          <path d="M3 3h18v18H3zM21 9H3M21 15H3M12 3v18"/>
        </svg>
        Show Data Table
      `;
    }
  });

  // Re-render chart on window resize for responsiveness
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (currentData.length > 0) {
        renderSVGChart(currentData);
      }
    }, 250);
  });
}

// --- Auto Refresh Scheduler ---
function setupAutoRefresh() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
  
  if (config.refreshInterval > 0) {
    refreshTimer = setInterval(() => {
      console.log('Auto-refreshing dashboard...');
      updateDashboard(true); // silent refresh (don't show full loading cover unless needed)
    }, config.refreshInterval);
  }
}

// --- Dashboard Logic Orchestration ---
function updateDashboard(silent = false) {
  if (config.mode === 'demo') {
    connectionStatusEl.className = 'status-badge demo';
    connectionStatusEl.querySelector('.status-text').textContent = 'Demo Mode';
    corsWarningEl.style.display = 'none';
    
    chartItemLabelEl.textContent = 'Simulated Humidity Item';
    chartTimeframeDescEl.textContent = `Displaying relative humidity over the last ${getTimeframeLabel(activeHours)} (Simulated)`;
    
    const data = generateDemoData(activeHours);
    processData(data);
  } else {
    // Live mode
    if (!config.url || !config.item) {
      // Not fully configured
      connectionStatusEl.className = 'status-badge warning-status';
      connectionStatusEl.querySelector('.status-text').textContent = 'Unconfigured';
      chartItemLabelEl.textContent = 'No Item Selected';
      chartTimeframeDescEl.textContent = 'Open Settings to connect to OpenHAB and select a humidity item.';
      processData([]);
      return;
    }
    
    fetchLivePersistenceData(silent);
  }
}

function getTimeframeLabel(hours) {
  if (hours === 2) return '2 Hours';
  if (hours === 6) return '6 Hours';
  if (hours === 24) return '24 Hours';
  if (hours === 168) return '7 Days';
  return `${hours} Hours`;
}

// --- OpenHAB Live API Operations ---
async function fetchOpenHABItems() {
  if (config.mode !== 'live' || !config.url) return;
  
  refreshItemsBtn.disabled = true;
  refreshItemsBtn.style.opacity = 0.5;
  
  const headers = { 'Accept': 'application/json' };
  if (config.token) {
    headers['Authorization'] = `Bearer ${config.token}`;
  }
  
  try {
    const response = await fetch(`${config.url}/rest/items?recursive=false`, { headers });
    
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    
    const items = await response.json();
    availableItems = items;
    corsWarningEl.style.display = 'none';
    
    // Filter items to find ones that are likely humidity
    // We look for: type is Number:Humidity, or name/label contains 'humidity'
    const humidityItems = items.filter(item => {
      const typeMatch = item.type && item.type.includes('Humidity');
      const nameMatch = item.name && item.name.toLowerCase().includes('humidity');
      const labelMatch = item.label && item.label.toLowerCase().includes('humidity');
      return typeMatch || nameMatch || labelMatch;
    });
    
    // Sort items alphabetically
    items.sort((a, b) => a.name.localeCompare(b.name));
    humidityItems.sort((a, b) => a.name.localeCompare(b.name));
    
    // Populate the dropdown
    configItemSelect.innerHTML = '';
    
    if (humidityItems.length > 0) {
      const optGroup = document.createElement('optgroup');
      optGroup.label = 'Suggested Humidity Items';
      humidityItems.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.name;
        opt.textContent = `${item.label || item.name} (${item.name})`;
        if (item.name === config.item) opt.selected = true;
        optGroup.appendChild(opt);
      });
      configItemSelect.appendChild(optGroup);
    }
    
    const allGroup = document.createElement('optgroup');
    allGroup.label = 'All Other Items';
    items.forEach(item => {
      // Don't duplicate if already in suggestions
      if (humidityItems.some(hi => hi.name === item.name)) return;
      const opt = document.createElement('option');
      opt.value = item.name;
      opt.textContent = `${item.label || item.name} (${item.name})`;
      if (item.name === config.item) opt.selected = true;
      allGroup.appendChild(opt);
    });
    configItemSelect.appendChild(allGroup);
    
    if (!config.item && configItemSelect.options.length > 0) {
      configItemSelect.selectedIndex = 0;
    }
    
    console.log(`Loaded ${items.length} items from OpenHAB`);
  } catch (err) {
    console.error('Failed to fetch OpenHAB items:', err);
    connectionStatusEl.className = 'status-badge error-status';
    connectionStatusEl.querySelector('.status-text').textContent = 'Connect Error';
    
    // Highlight potential CORS or network issues
    openhabConfiguredUrlEl.textContent = config.url;
    corsWarningEl.style.display = 'flex';
  } finally {
    refreshItemsBtn.disabled = false;
    refreshItemsBtn.style.opacity = 1;
  }
}

async function fetchLivePersistenceData(silent = false) {
  if (!silent) {
    chartLoadingOverlay.classList.add('active');
  }
  
  const startTime = new Date(Date.now() - activeHours * 3600 * 1000).toISOString();
  
  let fetchUrl = `${config.url}/rest/persistence/items/${config.item}?starttime=${encodeURIComponent(startTime)}`;
  if (config.persistence) {
    fetchUrl += `&serviceId=${encodeURIComponent(config.persistence)}`;
  }
  
  const headers = { 'Accept': 'application/json' };
  if (config.token) {
    headers['Authorization'] = `Bearer ${config.token}`;
  }
  
  if (diagnosticsPanel) {
    diagnosticsPanel.style.display = 'block';
    diagUrlEl.textContent = fetchUrl;
    diagStatusEl.textContent = 'Fetching...';
    diagCountEl.textContent = '--';
    diagResponseEl.textContent = 'Waiting for response...';
  }
  
  try {
    const response = await fetch(fetchUrl, { headers });
    const responseText = await response.text();
    
    if (diagnosticsPanel) {
      diagStatusEl.textContent = `${response.status} ${response.statusText}`;
      diagResponseEl.textContent = responseText.slice(0, 400) + (responseText.length > 400 ? '...' : '');
    }
    
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}: ${response.statusText}`);
    }
    
    let data;
    try {
      data = JSON.parse(responseText);
    } catch (parseErr) {
      throw new Error(`Invalid JSON response: ${parseErr.message}`);
    }
    
    corsWarningEl.style.display = 'none';
    connectionStatusEl.className = 'status-badge connected';
    connectionStatusEl.querySelector('.status-text').textContent = 'Connected';
    
    chartItemLabelEl.textContent = config.item;
    chartTimeframeDescEl.textContent = `Displaying relative humidity over the last ${getTimeframeLabel(activeHours)} from OpenHAB`;
    
    // Parse datapoints: OpenHAB can return a raw array [ {time, state}, ... ] or wrapped { name, datapoints: [...] }
    let rawPoints = [];
    if (Array.isArray(data)) {
      rawPoints = data;
    } else if (data && Array.isArray(data.datapoints)) {
      rawPoints = data.datapoints;
      if (data.name) {
        chartItemLabelEl.textContent = data.name;
      }
    } else if (data && Array.isArray(data.data)) {
      rawPoints = data.data;
    }
    
    let parsedPoints = rawPoints.map(dp => {
      const t = typeof dp.time === 'number' ? new Date(dp.time) : new Date(dp.time);
      const rawVal = String(dp.state).replace(/[^0-9.-]/g, '');
      const val = parseFloat(rawVal);
      return { time: t, value: isNaN(val) ? 0 : val };
    }).filter(p => !isNaN(p.time.getTime()));
    
    // Sort chronologically
    parsedPoints.sort((a, b) => a.time - b.time);
    
    if (diagnosticsPanel) {
      diagCountEl.textContent = parsedPoints.length;
    }
    
    processData(parsedPoints);
  } catch (err) {
    console.error('Failed to fetch persistence data:', err);
    connectionStatusEl.className = 'status-badge error-status';
    connectionStatusEl.querySelector('.status-text').textContent = 'API Error';
    
    if (diagnosticsPanel) {
      const isNetworkErr = err.name === 'TypeError' && err.message.toLowerCase().includes('fetch');
      diagStatusEl.textContent = isNetworkErr ? 'Network Error / CORS Block' : 'Error';
      diagResponseEl.textContent = err.message;
      diagCountEl.textContent = '0';
    }
    
    openhabConfiguredUrlEl.textContent = config.url;
    corsWarningEl.style.display = 'flex';
    
    // Visual indicators
    chartItemLabelEl.textContent = `${config.item} (Load Failed)`;
    processData([]);
  } finally {
    chartLoadingOverlay.classList.remove('active');
  }
}

// --- Data Processing & Metrics Calculation ---
function processData(dataPoints) {
  currentData = dataPoints;
  
  if (dataPoints.length === 0) {
    kpiCurrentEl.textContent = '--';
    kpiMaxEl.textContent = '--';
    kpiMinEl.textContent = '--';
    kpiAvgEl.textContent = '--';
    updateTrend(0, 0);
    renderEmptyChart();
    renderDataTable([]);
    return;
  }
  
  // Calculate Metrics
  const values = dataPoints.map(p => p.value);
  const current = values[values.length - 1];
  const max = Math.max(...values);
  const min = Math.min(...values);
  const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
  
  // Render KPI numbers
  kpiCurrentEl.textContent = current.toFixed(1);
  kpiMaxEl.textContent = max.toFixed(1);
  kpiMinEl.textContent = min.toFixed(1);
  kpiAvgEl.textContent = avg.toFixed(1);
  
  // Trend indicator: compare start of range with end of range
  // We compare the average of the first 10% of datapoints to the last 10% of datapoints
  const subsetSize = Math.max(1, Math.floor(dataPoints.length * 0.1));
  const startAvg = values.slice(0, subsetSize).reduce((s, v) => s + v, 0) / subsetSize;
  const endAvg = values.slice(-subsetSize).reduce((s, v) => s + v, 0) / subsetSize;
  updateTrend(startAvg, endAvg);
  
  // Render SVG Chart and Accessible Table
  renderSVGChart(dataPoints);
  renderDataTable(dataPoints);
}

function updateTrend(startVal, endVal) {
  const diff = endVal - startVal;
  const absDiff = Math.abs(diff);
  
  if (absDiff <= 1.2) {
    kpiTrendEl.className = 'kpi-trend stable';
    kpiTrendEl.setAttribute('aria-label', 'Trend: Stable');
    kpiTrendEl.querySelector('.trend-text').textContent = 'Stable';
    kpiTrendEl.querySelector('svg').innerHTML = '<line x1="5" y1="12" x2="19" y2="12"></line>';
  } else if (diff > 0) {
    kpiTrendEl.className = 'kpi-trend up';
    kpiTrendEl.setAttribute('aria-label', `Trend: Rising by ${diff.toFixed(1)}%`);
    kpiTrendEl.querySelector('.trend-text').textContent = `+${diff.toFixed(1)}%`;
    kpiTrendEl.querySelector('svg').innerHTML = '<polyline points="18 15 12 9 6 15"></polyline>';
  } else {
    kpiTrendEl.className = 'kpi-trend down';
    kpiTrendEl.setAttribute('aria-label', `Trend: Falling by ${absDiff.toFixed(1)}%`);
    kpiTrendEl.querySelector('.trend-text').textContent = `-${absDiff.toFixed(1)}%`;
    kpiTrendEl.querySelector('svg').innerHTML = '<polyline points="6 9 12 15 18 9"></polyline>';
  }
}

// --- Demo Data Generator ---
function generateDemoData(hours) {
  const data = [];
  const now = Date.now();
  const timeStepMs = getDemoStepMs(hours);
  const steps = Math.floor((hours * 3600 * 1000) / timeStepMs);
  
  // Base humidity fluctuation curve parameters (simulating day/night)
  // Humidity is usually higher at night (cold air) and lower during day
  const baseHumidity = 55; // Midpoint
  const amplitude = 12; // Fluctuation range (+/- 12%)
  const noiseScale = 1.8; // Random sensor noise
  
  for (let i = 0; i <= steps; i++) {
    const timestamp = now - (steps - i) * timeStepMs;
    const date = new Date(timestamp);
    const hourOfDay = date.getHours() + date.getMinutes() / 60;
    
    // Diurnal cycle: Peaks at 5:00 AM, bottoms out at 5:00 PM (17:00)
    // Cosine cycle: peaks at cos(0) when hourOfDay is 5.
    const cyclePhase = ((hourOfDay - 5) / 24) * 2 * Math.PI;
    const cycleVal = Math.cos(cyclePhase) * amplitude;
    
    // Add some random walk + white noise to make it realistic
    const whiteNoise = (Math.random() - 0.5) * noiseScale;
    
    // Slowly moving weather systems (using a low-frequency sine)
    const systemVal = Math.sin((timestamp / (24 * 3600 * 1000)) * Math.PI) * 5;
    
    const value = Math.max(10, Math.min(100, baseHumidity + cycleVal + systemVal + whiteNoise));
    
    data.push({ time: date, value });
  }
  
  return data;
}

function getDemoStepMs(hours) {
  if (hours <= 2) return 60000; // 1 minute
  if (hours <= 6) return 300000; // 5 minutes
  if (hours <= 24) return 900000; // 15 minutes
  return 3600000; // 1 hour for 7 days
}

// --- SVG Chart Rendering Engine ---
function renderSVGChart(data) {
  // Clear old dynamic SVG contents (keep defs)
  const dynamicNodes = svgChart.querySelectorAll('g, path, circle, line, rect');
  dynamicNodes.forEach(node => node.remove());
  
  const width = svgChart.clientWidth || svgChart.getBoundingClientRect().width || 800;
  const height = svgChart.clientHeight || svgChart.getBoundingClientRect().height || 350;
  
  // Settings for margins
  const margin = { top: 20, right: 30, bottom: 40, left: 45 };
  const graphWidth = width - margin.left - margin.right;
  const graphHeight = height - margin.top - margin.bottom;
  
  const values = data.map(d => d.value);
  const times = data.map(d => d.time.getTime());
  
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  
  // Nice scaling for Y-axis bounds
  let minYVal = Math.min(...values);
  let maxYVal = Math.max(...values);
  
  // Add padding to Y axis
  const yPadding = Math.max(1.0, (maxYVal - minYVal) * 0.15);
  minYVal = Math.max(0, Math.floor(minYVal - yPadding));
  maxYVal = Math.min(100, Math.ceil(maxYVal + yPadding));
  
  // If flatline, make sure we have some bounds
  if (minYVal === maxYVal) {
    minYVal = Math.max(0, minYVal - 5);
    maxYVal = Math.min(100, maxYVal + 5);
  }
  
  // Scaling helpers
  const getX = (t) => margin.left + ((t - minTime) / (maxTime - minTime || 1)) * graphWidth;
  const getY = (val) => margin.top + graphHeight - ((val - minYVal) / (maxYVal - minYVal)) * graphHeight;
  
  // Create group container
  const mainGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  svgChart.appendChild(mainGroup);
  
  // 1. Draw Gridlines & Y-axis labels
  const yTicks = 5; // Number of horizontal gridlines
  for (let i = 0; i < yTicks; i++) {
    const yVal = minYVal + (i * (maxYVal - minYVal)) / (yTicks - 1);
    const yCoord = getY(yVal);
    
    // Gridline
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', margin.left);
    line.setAttribute('y1', yCoord);
    line.setAttribute('x2', width - margin.right);
    line.setAttribute('y2', yCoord);
    line.setAttribute('class', 'chart-grid-line');
    mainGroup.appendChild(line);
    
    // Label
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', margin.left - 10);
    text.setAttribute('y', yCoord + 4);
    text.setAttribute('text-anchor', 'end');
    text.setAttribute('class', 'chart-axis-text');
    text.textContent = `${Math.round(yVal)}%`;
    mainGroup.appendChild(text);
  }
  
  // 2. Draw X-axis labels (Ticks)
  const xTicks = 6;
  const timeStep = (maxTime - minTime) / (xTicks - 1 || 1);
  for (let i = 0; i < xTicks; i++) {
    const tVal = minTime + i * timeStep;
    const xCoord = getX(tVal);
    
    // Text Label
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', xCoord);
    text.setAttribute('y', height - margin.bottom + 20);
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('class', 'chart-axis-text');
    text.textContent = formatXAxisTime(new Date(tVal), activeHours);
    mainGroup.appendChild(text);
  }
  
  // 3. Generate Path strings
  let pathD = '';
  let areaD = '';
  
  data.forEach((d, idx) => {
    const x = getX(d.time.getTime());
    const y = getY(d.value);
    
    if (idx === 0) {
      pathD += `M ${x} ${y}`;
      areaD += `M ${x} ${margin.top + graphHeight} L ${x} ${y}`;
    } else {
      pathD += ` L ${x} ${y}`;
      areaD += ` L ${x} ${y}`;
    }
  });
  
  if (data.length > 0) {
    const lastX = getX(data[data.length - 1].time.getTime());
    areaD += ` L ${lastX} ${margin.top + graphHeight} Z`;
  }
  
  // 4. Draw Area Fill
  if (areaD) {
    const areaPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    areaPath.setAttribute('d', areaD);
    areaPath.setAttribute('class', 'chart-area');
    mainGroup.appendChild(areaPath);
  }
  
  // 5. Draw Line Stroke
  if (pathD) {
    const linePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    linePath.setAttribute('d', pathD);
    linePath.setAttribute('class', 'chart-line');
    mainGroup.appendChild(linePath);
  }
  
  // 6. Draw Interactive Mouse Tracker elements
  const trackerLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  trackerLine.setAttribute('x1', 0);
  trackerLine.setAttribute('y1', margin.top);
  trackerLine.setAttribute('x2', 0);
  trackerLine.setAttribute('y2', margin.top + graphHeight);
  trackerLine.setAttribute('class', 'chart-tracker-line');
  mainGroup.appendChild(trackerLine);
  
  const trackerCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  trackerCircle.setAttribute('class', 'chart-tracker-circle');
  mainGroup.appendChild(trackerCircle);
  
  // Transparent overlay rect for mouse tracking
  const overlayRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  overlayRect.setAttribute('x', margin.left);
  overlayRect.setAttribute('y', margin.top);
  overlayRect.setAttribute('width', graphWidth);
  overlayRect.setAttribute('height', graphHeight);
  overlayRect.setAttribute('fill', 'transparent');
  overlayRect.setAttribute('style', 'cursor: crosshair;');
  mainGroup.appendChild(overlayRect);
  
  // Hover tracking logic
  const handleMouseMove = (e) => {
    // Get mouse coordinates relative to SVG
    const rect = svgChart.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    
    // Normalize X into graph space
    const graphX = Math.max(margin.left, Math.min(width - margin.right, mouseX));
    const pctX = (graphX - margin.left) / graphWidth;
    const targetTime = minTime + pctX * (maxTime - minTime);
    
    // Find closest data point
    let closestPoint = data[0];
    let minDiff = Infinity;
    
    data.forEach(p => {
      const diff = Math.abs(p.time.getTime() - targetTime);
      if (diff < minDiff) {
        minDiff = diff;
        closestPoint = p;
      }
    });
    
    if (closestPoint) {
      const finalX = getX(closestPoint.time.getTime());
      const finalY = getY(closestPoint.value);
      
      // Update tracker visual positions
      trackerLine.setAttribute('x1', finalX);
      trackerLine.setAttribute('x2', finalX);
      trackerLine.style.opacity = '1';
      
      trackerCircle.setAttribute('cx', finalX);
      trackerCircle.setAttribute('cy', finalY);
      trackerCircle.style.opacity = '1';
      
      // Update floating HTML tooltip content & location
      chartTooltipEl.style.opacity = '1';
      chartTooltipEl.style.left = `${finalX}px`;
      chartTooltipEl.style.top = `${finalY}px`;
      
      chartTooltipEl.querySelector('.chart-tooltip-time').textContent = formatTooltipTime(closestPoint.time);
      chartTooltipEl.querySelector('.chart-tooltip-value').textContent = `${closestPoint.value.toFixed(1)}%`;
    }
  };
  
  const handleMouseLeave = () => {
    trackerLine.style.opacity = '0';
    trackerCircle.style.opacity = '0';
    chartTooltipEl.style.opacity = '0';
  };
  
  overlayRect.addEventListener('mousemove', handleMouseMove);
  overlayRect.addEventListener('touchmove', (e) => {
    if (e.touches.length > 0) {
      handleMouseMove(e.touches[0]);
    }
  }, { passive: true });
  
  overlayRect.addEventListener('mouseleave', handleMouseLeave);
  overlayRect.addEventListener('touchend', handleMouseLeave);
}

function renderEmptyChart() {
  const dynamicNodes = svgChart.querySelectorAll('g, path, circle, line, rect');
  dynamicNodes.forEach(node => node.remove());
  
  const width = svgChart.clientWidth || 800;
  const height = svgChart.clientHeight || 350;
  
  const mainGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  svgChart.appendChild(mainGroup);
  
  const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  text.setAttribute('x', width / 2);
  text.setAttribute('y', height / 2);
  text.setAttribute('text-anchor', 'middle');
  text.setAttribute('class', 'chart-axis-text');
  text.setAttribute('style', 'font-size: 14px;');
  text.textContent = 'No historical data points available.';
  mainGroup.appendChild(text);
}

// --- Time Formatting Helpers ---
function formatXAxisTime(date, rangeHours) {
  if (rangeHours <= 2) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  if (rangeHours <= 24) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  // 7 days
  return date.toLocaleDateString([], { weekday: 'short', month: 'numeric', day: 'numeric' });
}

function formatTooltipTime(date) {
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: activeHours <= 2 ? '2-digit' : undefined
  });
}

// --- Accessible Data Table Renderer ---
function renderDataTable(data) {
  if (data.length === 0) {
    dataPointsTbody.innerHTML = `
      <tr>
        <td colspan="2" style="text-align: center; color: var(--text-secondary);">No data points to show.</td>
      </tr>
    `;
    return;
  }
  
  // Since showing hundreds of data points is overwhelming, we sub-sample for the visual data table
  // but keep it structured so users can inspect. We'll show a maximum of 50 rows.
  const step = Math.max(1, Math.ceil(data.length / 50));
  let html = '';
  
  for (let i = data.length - 1; i >= 0; i -= step) {
    const pt = data[i];
    const timeStr = pt.time.toLocaleString();
    html += `
      <tr>
        <td>${timeStr}</td>
        <td style="font-weight: 600; color: var(--accent-color);">${pt.value.toFixed(2)}%</td>
      </tr>
    `;
  }
  
  dataPointsTbody.innerHTML = html;
}
