# Packhouse Operations

## Project description

Packhouse Operations is a web-based operations and production dashboard for a fruit packhouse. It brings live production-line information and day-to-day packhouse tools together in one application, helping operations, quality, maintenance, inventory, fuel, and farm-planning teams work from a shared operational view.

The main dashboard presents Orphea production-line telemetry for Greenline and two Blueline sizers, including current run and lot information, cup-fill readings, throughput measures, trends, and line utilization. Supporting workspaces cover quality-control records, packing instructions, half-pallet setup, maintenance status and history, packing-material stock and carton waste, diesel and paraffin, farmer records, and the PackerDashboard's production and fruit-intelligence views.

The application is built as a lightweight browser-based frontend with a Node.js server for application APIs and integrations. Supabase provides user authentication and shared data capabilities; the server connects to Microsoft SQL Server databases used by Orphea and Paltrack. Data persistence depends on the feature: some records are shared through configured services, while selected tools explicitly keep browser-local data.

## Main capabilities

- View live production and sizing information for packhouse lines.
- Review production trends, utilization, packer performance, and fruit quality and size information.
- Load Paltrack output in Fruit Intelligence even when an Orphea line is unavailable; produced-weight and efficiency comparisons are marked incomplete in that case.
- Load the active packer roster directly from Paltrack's `dbo.sw_packer_codes` table.
- Refresh live dashboard, Orphea, packer-roster, and lot-history data every minute while a page is visible, without reloading the page.
- Generate, print, and download date-specific daily production reports with Paltrack packer output and Orphea production by line.
- Maintain quality-control results and related operational records.
- Track packing-material stock, receipts, usage, wastage, and carton-waste activity.
- Manage fuel readings, transfers, and usage.
- Browse farm details loaded from Paltrack's `dbo.pp_farm` table and plan harvest forecasts.
- Record daily worker and packer attendance and absences by week, review the current week's summary on the dashboard, and use dated history for staffing plans.
- Place and save a personal map pin in the farm dashboard's current browser.
- Use Supabase authentication and shared data features where configured.
- Access the dashboards from desktop and mobile layouts.

## Technology

- Frontend: HTML, CSS, and JavaScript.
- Server: Node.js using the built-in HTTP server.
- Databases and services: Microsoft SQL Server (`mssql`), Supabase, and Firebase dependencies.
- Charts and spreadsheets: Chart.js and SheetJS (`xlsx`).

## Workspace layout

- `Pages/` contains the legacy frontend HTML pages.
- `JavaScript/` contains the legacy frontend JavaScript, including shared configuration and browser utilities.
- `CSS/` contains the legacy frontend stylesheets.
- `images/` contains shared image assets.
- `server/` contains the Node.js API and server-only modules.
- `PackerDashboard/` remains a self-contained dashboard with its own page, `js/`, `css/`, and data folders.
- `PACKHOUSE/` remains the separate TypeScript API/portal project.

## Run locally

Install the dependencies and start the application from the project directory:

```sh
npm install
npm start
```

By default, the server listens on port `3000`. Open `http://localhost:3000` in a browser.

## GitHub Pages

Pushes to `main` deploy the static frontend through `.github/workflows/deploy-pages.yml`. The repository root redirects to `Pages/index.html`, so the public view is available at:

```text
https://packhouse-operations.com/
```

GitHub Pages hosts the browser frontend only. It does not run the Node.js server, SQL Server connections, AI summary route, chat API, Paltrack/Orphea API routes, or other `/api/*` endpoints. Those features require the Node server to remain local or be deployed separately, with the frontend configured to use that hosted API. Supabase-backed pages can still use their configured browser client and authentication after the GitHub Pages URL is added to the Supabase Auth redirect allow-list.

Configure environment-specific database and messaging credentials in a local `.env.local` or `.env` file. See `.env.example` for the supported settings. Keep real credentials out of source control. Supabase browser configuration is provided separately in `JavaScript/supabase-config.js`; use the project's intended Supabase URL and public client key, and never put a service-role key in browser code.

Live Orphea and Paltrack features require network access to their SQL Server instances and valid server-side credentials. Shared Supabase features require the corresponding Supabase schema and access policies to be configured in the Supabase project.

### Sharing QC and half-pallet records

To let every signed-in user view QC results and half-pallet setups, run `SQL/shared-qc-half-pallet-state.sql` in the Supabase SQL Editor as a project administrator. Users still need the existing QC or dashboard write permission to add or change records.

### Restricting the reports account

To give `reports@unipack.co.za` dashboard and read-only maintenance-page access, create the account in Supabase Auth first, then run `SQL/maintenance-reports-access-schema.sql` in the Supabase SQL Editor as a project administrator. This standalone RBAC schema replaces any roles currently assigned to that account.

To grant that account full app permissions instead, run `SQL/grant-full-app-access.sql` in the Supabase SQL Editor. It replaces that account's roles with `manager`; change `target_email` in the script if a different account should receive access. The restricted maintenance-page check uses the specific role rather than a general permission, so managers are not mistakenly redirected.

The app hides unrelated navigation and redirects this role away from non-maintenance pages. This is a browser-level restriction, not authorization for the Node API: API routes that do not validate a Supabase session remain accessible independently. Protect sensitive API data with server-side authentication and authorization before treating this as a security boundary.

AI production summaries use the OpenAI Agents API from the Node.js server; credentials are never sent to the browser. Summary requests require a valid signed-in Supabase session and are rate-limited. Configure `OPENAI_API_KEY` with `api.agents.read`, `api.agents.write`, and `api.responses.write` permissions, and set `OPENAI_AGENT_SESSION_ID` to the Production session ID in `.env` or `.env.local`. Keep both values out of source control. The app sends normalized, anonymized production metrics to this shared session, so its conversation history is retained by OpenAI. Requests are serialized within each Node.js server process. Agents API usage is billed under the account associated with the API key. See the [Agents API quickstart](https://developers.openai.com/api/docs/guides/agents-api/quickstart).
