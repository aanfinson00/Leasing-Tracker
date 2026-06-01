// =============================================================================
// Tool: list_sharepoint_files
// =============================================================================

import { z } from 'zod';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';
import { listFromShareUrl, SharePointConfigError } from '../lib/sharepoint.js';

const argsSchema = z
  .object({
    share_url: z.string().describe(
      'A SharePoint folder or file "anyone with the link" share URL. ' +
      'Typically pulled from a deal.sharepointUrl or rentroll.sharepointUrl.'
    ),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

export const listSharepointFilesTool = {
  name: 'list_sharepoint_files',
  description:
    'Enumerate files (and sub-folders) inside a SharePoint share URL. Returns ' +
    'name / size / mime / lastModifiedDateTime / webUrl for each item. Folder ' +
    'share URLs return their children; file share URLs return the single file. ' +
    'Requires the Vercel env vars MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET to ' +
    'be configured by IT — see docs/SHAREPOINT_MCP_SETUP.md.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    try {
      const files = await listFromShareUrl(args.share_url);
      return {
        count: files.length,
        files,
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
