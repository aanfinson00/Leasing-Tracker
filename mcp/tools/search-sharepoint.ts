// =============================================================================
// Tool: search_sharepoint
// =============================================================================

import { z } from 'zod';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';
import { searchDriveItems, SharePointConfigError } from '../lib/sharepoint.js';

const argsSchema = z
  .object({
    query: z.string().describe('Keyword search string. Searches filenames + content where supported.'),
    scope_url: z.string().describe(
      'Optional SharePoint URL to scope the search to (e.g. a deal\'s folder). ' +
      'Omit to search across everything the app has access to.'
    ).optional(),
    limit: z.number().int().min(1).max(100).describe('Max hits. Default 25, capped 100.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

export const searchSharepointTool = {
  name: 'search_sharepoint',
  description:
    'Keyword search across SharePoint driveItems (files + folders). Returns ' +
    'name, webUrl, and a snippet summary for each hit. Optionally scope to a ' +
    'specific folder URL via `scope_url`. Backed by Microsoft Graph /search/' +
    'query API which indexes filenames AND file contents (Word / Excel / ' +
    'PowerPoint / PDF where Office text extraction has run). Requires the ' +
    'SharePoint env vars configured — see docs/SHAREPOINT_MCP_SETUP.md.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    try {
      const hits = await searchDriveItems(args.query, args.scope_url, args.limit ?? 25);
      return {
        count: hits.length,
        query: args.query,
        scope_url: args.scope_url ?? null,
        hits,
      };
    } catch (err) {
      if (err instanceof SharePointConfigError) {
        return {
          error: 'sharepoint_not_configured',
          message: err.message,
          setupDocsPath: 'docs/SHAREPOINT_MCP_SETUP.md',
        };
      }
      throw err;
    }
  },
} as const;
