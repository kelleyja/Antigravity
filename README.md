# OpenHAB Humidity Dashboard

A beautiful, premium, lightweight dashboard for visualizing relative humidity values over time from an OpenHAB server.

## Features

- 🌓 **Auto & Manual Theme System:** Seamless dark/light theme switching using CSS `light-dark()` variables, defaulting to system/OS preference.
- 📊 **Interactive SVG Charting:** Dynamic scaling, grid lines, and interactive hover tracker tooltips showing exact timestamps and values with zero external dependencies.
- ⚙️ **Configurable Settings:** Set server URLs, API tokens, select specific OpenHAB humidity items dynamically, and configure auto-refresh frequencies.
- ⚡ **Demo Mode:** Fully functional simulated mode (diurnal cycle fluctuation + high frequency noise) so the app can be tested or demoed without a connection.
- ♿ **Accessibility First:** Screen-reader accessible data structures, semantic HTML layouts, and a togglable tabular view of raw data.
- 📦 **Bypass CORS Workaround:** Guided steps to serve directly on OpenHAB's host to resolve Cross-Origin Resource Sharing blocks.

## Getting Started

### Option 1: Demo / Sandbox Testing
1. Simply open the `index.html` file in your browser.
2. The dashboard will automatically launch in **Demo Mode**, generating synthetic, realistic daily humidity curves.
3. Click the gear icon on the header to configure refresh frequencies or toggle the theme.

### Option 2: Live Server Integration (Bypassing CORS)
Because modern browsers block direct HTTP requests from local files (`file://` or custom local hosts) to your OpenHAB REST API (typically running on port `8080`), you should run the dashboard directly on the OpenHAB server's built-in static file server:

1. Locate your OpenHAB configuration directory (commonly `/etc/openhab` on Linux or `C:\openhab` on Windows).
2. Inside it, find the `conf/html/` folder.
3. Copy the following files from this repository directly into `conf/html/`:
   - `index.html`
   - `style.css`
   - `app.js`
4. Access the dashboard from any browser on your network at:
   ```text
   http://{YOUR_OPENHAB_IP}:8080/static/index.html
   ```
5. Open the **Settings Panel** (gear icon) in the dashboard:
   - Change the **Operation Mode** to **Live OpenHAB Server**.
   - Input your Server URL (e.g. `http://localhost:8080` if accessing locally, or matching your IP).
   - Enter your **API Token** if your OpenHAB instance has authentication enabled (standard on OpenHAB 3+ and 4+).
   - Click the reload circle next to the **Humidity Item** dropdown. This will fetch all active items on your system.
   - Select your humidity sensor item (e.g. `LivingRoom_Humidity`).
   - Click **Save Configuration**.

### Option 3: Local Dev Server with CORS Enabled
If you want to run the dashboard from a standalone local server, you must enable CORS in OpenHAB:
1. Navigate to your OpenHAB Main UI &rarr; **Settings** &rarr; **System Services** &rarr; **REST API**.
2. Enable **Allow CORS** (Allow Cross-Origin Resource Sharing).
3. Open the settings in the dashboard, select **Live OpenHAB Server**, configure your API Token and URL, and save.

## File Structure
- `index.html` - Structural layout, status badges, accessibility tables, and setup forms.
- `style.css` - Visual tokens (colors, gradients, glassmorphism, responsive grids) and transitions.
- `app.js` - Configuration state, API client, SVG rendering math, and calculations.
