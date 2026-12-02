# Windows backend and GitHub Pages

The public dashboard is hosted by GitHub Pages, while the Node API remains on the Packhouse Windows machine. Cloudflare Tunnel publishes the local Node server through an HTTPS hostname without opening an inbound router port.

## 1. Keep backend secrets on Windows

Create `.env.local` in the project root on the Windows machine. Use `.env.example` as the starting point and fill in the database, Paltrack, Orphea, OpenAI, and WhatsApp values needed by the backend.

`.env.local` is ignored by Git. Do not put these values in frontend JavaScript, GitHub Pages, or a committed workflow file.

Set the public frontend origin so the API only advertises the intended browser origin:

```text
FRONTEND_ORIGIN=https://packhouse-operations.com
PORT=3000
HOST=0.0.0.0
```

If you choose to use `www.packhouse-operations.com` as the main site address instead, change `FRONTEND_ORIGIN` to that exact origin.

## 2. Start and check the Node backend

From the project folder:

```powershell
npm install
npm start
Invoke-WebRequest http://localhost:3000/health
```

The health response should contain `"ok":true`. The existing `start.bat` can also start the server.

## 3. Create the Cloudflare Tunnel

Install `cloudflared` on the same Windows machine, then sign in using the Cloudflare account that manages the DNS zone. These commands require an interactive browser sign-in and should be run by the machine administrator:

```powershell
cloudflared tunnel login
cloudflared tunnel create packhouse-api
cloudflared tunnel route dns packhouse-api api.packhouse-operations.com
```

Copy `cloudflared/config.example.yml` to `cloudflared/config.yml`, replacing the placeholders with the tunnel UUID, credentials file path, and real hostname. Then test it:

```powershell
cloudflared tunnel --config .\cloudflared\config.yml run packhouse-api
```

After the test succeeds, install `cloudflared` as a Windows service so it starts with the machine. Follow the current Cloudflare service-install instructions for the installed version; do not commit the generated credentials file.

## 4. Point the Pages frontend at the API

Once the tunnel is working, set the public API hostname in `JavaScript/api-config.js`:

```js
window.PACKHOUSE_API_BASE_URL = 'https://api.packhouse-operations.com'
```

Commit and push that one public URL to `main`. No secret is needed in GitHub for this connection. The frontend rewrites `/api/...` and the chat event stream to the Windows backend; local development continues to use same-origin requests while the value is empty.

## 5. Connect the custom domain

The repository now contains a `CNAME` file for `packhouse-operations.com`. In GitHub, open `SHaneA101/PackhouseOPS` → **Settings** → **Pages**, keep **GitHub Actions** as the source, and set the custom domain to `packhouse-operations.com`. GitHub must know the custom domain before the DNS records are added.

In Cloudflare DNS, add these GitHub Pages records for the apex domain:

```text
@   A   185.199.108.153
@   A   185.199.109.153
@   A   185.199.110.153
@   A   185.199.111.153
www CNAME SHaneA101.github.io
```

Use DNS-only while GitHub is issuing the Pages certificate. After HTTPS is active, Cloudflare proxying can be enabled if required. The `api.packhouse-operations.com` DNS record is created by `cloudflared tunnel route dns`; do not add a second manual record for it.

## Troubleshooting

- `http://localhost:3000/health` fails: start or restart the Node server and check the server log.
- The public `/health` fails: check the tunnel hostname, tunnel service, and that the Node server is listening on port 3000.
- Browser CORS errors: make `FRONTEND_ORIGIN` exactly match the Pages origin, with no trailing slash.
- Data disappears after a restart: the chat and bins JSON stores are local files on this machine. Back them up; they are intentionally not committed to Git.
