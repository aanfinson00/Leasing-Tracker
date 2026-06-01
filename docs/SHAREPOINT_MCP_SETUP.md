# SharePoint MCP — Setup Guide

The Leasing-Tracker MCP server has three SharePoint tools that let Claude
read files from your SharePoint folders given an "anyone with the link"
share URL stored on a deal or rent-roll row.

The tools are **dormant** until your IT admin provisions a Microsoft
Entra (Azure AD) application registration and grants the required
permissions. This document is a copy-paste template you can forward to
your admin, plus instructions for plugging the resulting credentials
into the Vercel environment.

---

## What the tools do

| Tool | What it does |
|---|---|
| `list_sharepoint_files(share_url)` | Returns filenames, sizes, mime types, last-modified, and webUrl for every file in a SharePoint share URL (folder or single-file). |
| `read_sharepoint_file(share_url, filename?)` | Downloads a file's raw bytes (base64). For folder URLs, pass `filename`. Capped at 5 MB. |
| `search_sharepoint(query, scope_url?, limit?)` | Keyword search across SharePoint driveItems via Microsoft Graph `/search/query`. Indexes filenames + content. Optional scope. |

All three are tagged `read` role — they can be revoked / restricted on a
per-token basis via the existing MCP role gate.

---

## Email template for your IT admin

> Subject: App registration request — Leasing-Tracker MCP (SharePoint read)
>
> Hi [admin name],
>
> Please register a Microsoft Entra (Azure AD) application so a
> server-side automation tool can read files from SharePoint folders
> we explicitly share with it via "anyone with the link" share URLs.
> The application reads only — it cannot write, delete, or modify.
>
> **App name**: `Leasing-Tracker MCP`
>
> **Authentication type**: Client credentials (app-only). No user sign-in flow.
>
> **API permissions needed** (Microsoft Graph, Application):
> - `Files.Read.All` — required to read driveItem contents
> - `Sites.Read.All` — required for the /search/query endpoint to index across SharePoint sites
>
> **Admin consent**: required on both permissions (consent-on-behalf-of-tenant).
>
> **Redirect URIs**: none (client-credentials flow has no redirect).
>
> **Certificates & secrets**: please generate one client secret with a
> 12-month validity. I will rotate before expiry.
>
> **What I need back**:
> 1. Directory (tenant) ID
> 2. Application (client) ID
> 3. Client secret value (the long string, not the secret ID)
>
> The credentials will be stored in our hosting platform's encrypted
> environment variable store (Vercel) and never committed to the repo.
> The tool only fetches files via share URLs that I personally embed
> in deal records — it cannot enumerate the tenant or read arbitrary
> files without me providing a specific share link first.
>
> Thanks,
> [your name]

---

## After IT delivers the credentials

1. Open the Vercel project dashboard for `leasing-tracker`.
2. Go to **Settings → Environment Variables**.
3. Add three variables (production scope at minimum; add preview/development if you want them on PR deploys too):

   | Name | Value |
   |---|---|
   | `MS_TENANT_ID` | Directory (tenant) ID from IT |
   | `MS_CLIENT_ID` | Application (client) ID from IT |
   | `MS_CLIENT_SECRET` | Client secret value from IT |

4. Click **Redeploy** on the latest deployment so the new env vars are picked up.
5. Test from an MCP-enabled Claude session:
   - Paste a SharePoint share URL into a deal's `sharepointUrl` field
   - Ask Claude: "List files in the SharePoint folder for {deal name}"
   - You should get back a list of files in the folder

---

## Troubleshooting

**"SharePoint integration not configured. Missing env vars: MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET"**
The env vars haven't been added (or the deployment hasn't been redeployed since they were added). Re-deploy in Vercel.

**"Graph token request failed (401): invalid_client"**
The client secret is wrong (or expired). Ask IT to generate a new one and update `MS_CLIENT_SECRET`.

**"Graph /shares/{token}/driveItem failed (404)"**
The share URL is invalid, the link has been revoked, or the link's audience doesn't include the application. Re-generate an "anyone with the link" share URL in SharePoint.

**"Graph /shares/{token}/driveItem failed (403)"**
The admin hasn't yet granted consent on `Files.Read.All`. Confirm in the Azure portal under the app's API permissions tab that the status shows a green checkmark for both permissions.

**"Graph /search/query failed (403)"**
`Sites.Read.All` consent is missing — same fix as above.

---

## Security notes

- The client secret is the keys-to-the-kingdom for this app. Treat it like a password.
- The tool only ever fetches files via share URLs that you embed in deal records. It does not enumerate the tenant.
- If a secret leaks, rotate it in the Azure portal (Certificates & secrets → New client secret), then update `MS_CLIENT_SECRET` in Vercel and redeploy.
- Rotation cadence: every 12 months at minimum. Set a calendar reminder for ~11 months out.
