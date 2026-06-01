// =============================================================================
// Tool: read_sharepoint_file
// =============================================================================

import { z } from 'zod';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';
import { readFromShareUrl, SharePointConfigError } from '../lib/sharepoint.js';

const argsSchema = z
  .object({
    share_url: z.string().describe('SharePoint share URL (folder or file).'),
    filename: z.string().describe(
      'When share_url points to a folder, the filename within it to read. ' +
      'Omit when share_url points directly at a single file.'
    ).optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

const MAX_BYTES_RETURNED = 5 * 1024 * 1024; // 5 MB cap on returned base64 payload

export const readSharepointFileTool = {
  name: 'read_sharepoint_file',
  description:
    'Download a file from a SharePoint share URL and return its raw bytes as ' +
    'base64. For folder share URLs, pass `filename` to identify which file. ' +
    'Caller must decode the base64 to parse the content (PDF / Excel / Word / ' +
    'text). Payload capped at 5 MB; for larger files use the webUrl from ' +
    'list_sharepoint_files. Requires SharePoint env vars configured — see ' +
    'docs/SHAREPOINT_MCP_SETUP.md.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    try {
      const file = await readFromShareUrl(args.share_url, args.filename);
      if (file.sizeBytes > MAX_BYTES_RETURNED) {
        return {
          error: 'file_too_large',
          message: `File is ${file.sizeBytes} bytes — exceeds the 5 MB MCP payload cap. Open ${file.name} directly in SharePoint.`,
          name: file.name,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
        };
      }
      return {
        name: file.name,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        contentBase64: file.contentBase64,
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
