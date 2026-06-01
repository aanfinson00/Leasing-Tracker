// =============================================================================
// Microsoft Graph helper for SharePoint file access.
//
// Auth: client-credentials (app-only). Requires three env vars set in Vercel:
//   - MS_TENANT_ID    (Azure AD directory / tenant id)
//   - MS_CLIENT_ID    (application / client id)
//   - MS_CLIENT_SECRET (client secret value)
//
// Required Graph application permissions (admin consent granted):
//   - Files.Read.All
//   - Sites.Read.All
//
// All three tools (list / read / search) bail out with a clear error if any
// env var is missing — the integration is dormant until IT provisions the
// app + an admin consents to the permissions.
// =============================================================================

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';
const TOKEN_TTL_BUFFER_SECONDS = 60; // refresh ≥1 min before expiry

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

let cachedToken: CachedToken | null = null;

export class SharePointConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SharePointConfigError';
  }
}

function getEnv(): { tenantId: string; clientId: string; clientSecret: string } {
  const tenantId = process.env.MS_TENANT_ID?.trim();
  const clientId = process.env.MS_CLIENT_ID?.trim();
  const clientSecret = process.env.MS_CLIENT_SECRET?.trim();
  const missing: string[] = [];
  if (!tenantId) missing.push('MS_TENANT_ID');
  if (!clientId) missing.push('MS_CLIENT_ID');
  if (!clientSecret) missing.push('MS_CLIENT_SECRET');
  if (missing.length > 0) {
    throw new SharePointConfigError(
      `SharePoint integration not configured. Missing env vars: ${missing.join(', ')}. ` +
      `See docs/SHAREPOINT_MCP_SETUP.md for the IT request template.`
    );
  }
  return { tenantId: tenantId!, clientId: clientId!, clientSecret: clientSecret! };
}

/**
 * Acquire (or reuse cached) an app-only access token via client-credentials flow.
 * The token caches in memory across MCP requests within the same serverless
 * function lifetime — Vercel cold starts reset it but warm invocations skip the
 * round-trip to Azure.
 */
async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAtMs > Date.now() + TOKEN_TTL_BUFFER_SECONDS * 1000) {
    return cachedToken.accessToken;
  }
  const { tenantId, clientId, clientSecret } = getEnv();
  const url = `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
  });
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Graph token request failed (${res.status}): ${errText.slice(0, 300)}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    accessToken: data.access_token,
    expiresAtMs: Date.now() + data.expires_in * 1000,
  };
  return cachedToken.accessToken;
}

/**
 * Encode a SharePoint share URL into the "sharing token" format Graph uses
 * at /shares/{token}. Per Graph docs:
 *   token = "u!" + base64url(url) with trailing "=" stripped
 */
export function encodeShareUrl(url: string): string {
  const base64 = Buffer.from(url, 'utf8').toString('base64');
  // base64url: + → -, / → _, remove trailing =
  const urlSafe = base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `u!${urlSafe}`;
}

async function graphFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = await getAccessToken();
  const url = path.startsWith('http') ? path : `${GRAPH_BASE}${path}`;
  return fetch(url, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      authorization: `Bearer ${token}`,
    },
  });
}

export interface SharePointFile {
  id: string;
  name: string;
  size: number | null;
  mimeType: string | null;
  webUrl: string | null;
  lastModifiedDateTime: string | null;
  isFolder: boolean;
  childCount: number | null;
}

interface RawDriveItem {
  id: string;
  name: string;
  size?: number;
  webUrl?: string;
  lastModifiedDateTime?: string;
  folder?: { childCount?: number };
  file?: { mimeType?: string };
}

/**
 * Resolve a SharePoint share URL to a driveItem, then list its children.
 * Works for both folder share links (returns the folder's contents) and file
 * share links (returns a single-item list).
 */
export async function listFromShareUrl(shareUrl: string): Promise<SharePointFile[]> {
  const token = encodeShareUrl(shareUrl);
  // First resolve the driveItem to know whether it's a file or folder.
  const itemRes = await graphFetch(`/shares/${encodeURIComponent(token)}/driveItem`);
  if (!itemRes.ok) {
    const t = await itemRes.text();
    throw new Error(`Graph /shares/{token}/driveItem failed (${itemRes.status}): ${t.slice(0, 300)}`);
  }
  const item = (await itemRes.json()) as RawDriveItem;

  // If it's a file share, return just that file.
  if (item.file) {
    return [toSharePointFile(item)];
  }

  // It's a folder — fetch children.
  const childrenRes = await graphFetch(
    `/shares/${encodeURIComponent(token)}/driveItem/children?$top=200&$select=id,name,size,webUrl,lastModifiedDateTime,folder,file`
  );
  if (!childrenRes.ok) {
    const t = await childrenRes.text();
    throw new Error(`Graph /shares/{token}/driveItem/children failed (${childrenRes.status}): ${t.slice(0, 300)}`);
  }
  const data = (await childrenRes.json()) as { value: RawDriveItem[] };
  return (data.value ?? []).map(toSharePointFile);
}

function toSharePointFile(item: RawDriveItem): SharePointFile {
  return {
    id: item.id,
    name: item.name,
    size: item.size ?? null,
    mimeType: item.file?.mimeType ?? null,
    webUrl: item.webUrl ?? null,
    lastModifiedDateTime: item.lastModifiedDateTime ?? null,
    isFolder: !!item.folder,
    childCount: item.folder?.childCount ?? null,
  };
}

export interface SharePointFileContent {
  name: string;
  mimeType: string | null;
  /** Base64-encoded raw bytes. Callers decide whether to decode + parse. */
  contentBase64: string;
  sizeBytes: number;
}

/**
 * Resolve a share URL to a file driveItem and download its content.
 * For folder share URLs, requires a specific filename to locate within
 * the folder. Returns base64-encoded bytes so binary files (PDFs / Office
 * docs) round-trip cleanly through JSON.
 */
export async function readFromShareUrl(
  shareUrl: string,
  filenameWithinFolder?: string
): Promise<SharePointFileContent> {
  const token = encodeShareUrl(shareUrl);
  const itemRes = await graphFetch(`/shares/${encodeURIComponent(token)}/driveItem`);
  if (!itemRes.ok) {
    throw new Error(`resolve share failed (${itemRes.status}): ${(await itemRes.text()).slice(0, 300)}`);
  }
  const item = (await itemRes.json()) as RawDriveItem;

  let targetId = item.id;
  let targetName = item.name;
  let targetMime = item.file?.mimeType ?? null;

  if (item.folder) {
    if (!filenameWithinFolder) {
      throw new Error(
        'Share URL points to a folder; pass `filename` to identify which file to read. ' +
        'Use list_sharepoint_files first to enumerate the folder.'
      );
    }
    // Find the child file by name.
    const childrenRes = await graphFetch(
      `/shares/${encodeURIComponent(token)}/driveItem/children?$top=200`
    );
    if (!childrenRes.ok) {
      throw new Error(`children fetch failed (${childrenRes.status}): ${(await childrenRes.text()).slice(0, 300)}`);
    }
    const children = (await childrenRes.json()) as { value: RawDriveItem[] };
    const match = (children.value ?? []).find(
      (c) => c.name.toLowerCase() === filenameWithinFolder.toLowerCase()
    );
    if (!match) {
      throw new Error(`Filename "${filenameWithinFolder}" not found in shared folder.`);
    }
    targetId = match.id;
    targetName = match.name;
    targetMime = match.file?.mimeType ?? null;
  }

  // Now download content. The /content endpoint returns the raw bytes.
  // We need the drive id + item id to use the standard /drives/{}/items/{}
  // endpoint, OR we can use /shares/{}/driveItem/content directly when the
  // share URL points at the file itself.
  let contentUrl: string;
  if (item.folder && filenameWithinFolder) {
    // Use the resolved child's @microsoft.graph.downloadUrl by re-fetching.
    const dlRes = await graphFetch(
      `/shares/${encodeURIComponent(token)}/driveItem/children/${encodeURIComponent(targetId)}/content`
    );
    if (!dlRes.ok) {
      // Fallback: search the children with downloadUrl
      throw new Error(`download failed (${dlRes.status}): ${(await dlRes.text()).slice(0, 300)}`);
    }
    const buf = Buffer.from(await dlRes.arrayBuffer());
    return {
      name: targetName,
      mimeType: targetMime,
      contentBase64: buf.toString('base64'),
      sizeBytes: buf.length,
    };
  }
  contentUrl = `/shares/${encodeURIComponent(token)}/driveItem/content`;
  const dlRes = await graphFetch(contentUrl);
  if (!dlRes.ok) {
    throw new Error(`download failed (${dlRes.status}): ${(await dlRes.text()).slice(0, 300)}`);
  }
  const buf = Buffer.from(await dlRes.arrayBuffer());
  return {
    name: targetName,
    mimeType: targetMime,
    contentBase64: buf.toString('base64'),
    sizeBytes: buf.length,
  };
}

export interface SharePointSearchHit {
  id: string;
  name: string;
  webUrl: string | null;
  summary: string | null;
  hitsContainerSource: string | null;
}

/**
 * Search across all driveItems the app has access to. Uses Graph's /search/query
 * endpoint with entityTypes=["driveItem"]. Optional `scopeUrl` constrains to a
 * specific site/folder.
 */
export async function searchDriveItems(
  query: string,
  scopeUrl?: string,
  limit = 25
): Promise<SharePointSearchHit[]> {
  const body = {
    requests: [
      {
        entityTypes: ['driveItem'],
        query: {
          queryString: scopeUrl
            ? `${query} path:"${scopeUrl}"`
            : query,
        },
        from: 0,
        size: Math.min(Math.max(limit, 1), 100),
      },
    ],
  };
  const res = await graphFetch(`/search/query`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Graph /search/query failed (${res.status}): ${t.slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    value?: Array<{
      hitsContainers?: Array<{
        hits?: Array<{
          hitId: string;
          summary?: string;
          resource?: { id?: string; name?: string; webUrl?: string };
          source?: string;
        }>;
      }>;
    }>;
  };
  const hits: SharePointSearchHit[] = [];
  for (const v of data.value ?? []) {
    for (const c of v.hitsContainers ?? []) {
      for (const h of c.hits ?? []) {
        hits.push({
          id: h.resource?.id ?? h.hitId,
          name: h.resource?.name ?? '(unnamed)',
          webUrl: h.resource?.webUrl ?? null,
          summary: h.summary ?? null,
          hitsContainerSource: h.source ?? null,
        });
      }
    }
  }
  return hits;
}
