// =============================================================================
// Tool: update_am_pending_item
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    id: z.string().uuid().describe('UUID of the AM pending item.'),
    status: z.string().describe('Open / In Progress / Waiting / Done / Cancelled').optional(),
    priority: z.string().describe('High / Medium / Low').optional(),
    owner: z.string().nullable().optional(),
    due_date: z.string().describe('YYYY-MM-DD').nullable().optional(),
    completed_date: z.string().describe('YYYY-MM-DD — typically set when status flips to Done').nullable().optional(),
    description: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
    link: z.string().nullable().optional(),
    projectUuid: z.string().uuid().nullable().describe('FK to projects.id. Pass null to unlink.').optional(),
    metadata: z.record(z.string(), z.unknown()).describe('Shallow-merged into existing metadata (keys you omit stay). To clear a key, pass it explicitly as null.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

const MAP: Record<string, string> = {
  status: 'status',
  priority: 'priority',
  owner: 'owner',
  due_date: 'due_date',
  completed_date: 'completed_date',
  description: 'description',
  notes: 'notes',
  link: 'link',
  projectUuid: 'project_uuid',
};

export const updateAmPendingItemTool = {
  name: 'update_am_pending_item',
  description:
    'Patch an AM pending item. Common flows: flip status to Done + set ' +
    'completed_date; re-assign owner; update due_date; append to notes. Only ' +
    'fields you pass are touched; omit to leave unchanged.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const [key, col] of Object.entries(MAP)) {
      if (key in args) patch[col] = (args as Record<string, unknown>)[key];
    }

    const sb = getServiceClient();

    if (args.metadata !== undefined) {
      const { data: existing, error: readErr } = await sb
        .from('am_pending_items')
        .select('metadata')
        .eq('id', args.id)
        .single();
      if (readErr) throw new Error(`Read existing metadata failed: ${readErr.message}`);
      patch.metadata = { ...(existing?.metadata ?? {}), ...args.metadata };
    }

    if (Object.keys(patch).length === 1) {
      throw new Error('update_am_pending_item: no fields to update');
    }
    // Convenience: if status flips to Done and completed_date is unset, fill today.
    if (patch.status === 'Done' && !('completed_date' in patch)) {
      patch.completed_date = new Date().toISOString().slice(0, 10);
    }
    const { data, error } = await sb
      .from('am_pending_items')
      .update(patch)
      .eq('id', args.id)
      .select('*')
      .single();
    if (error) throw new Error(`update_am_pending_item failed: ${error.message}`);
    if (!data) throw new Error(`am_pending_item ${args.id} not found`);
    return { updated: data, patched_fields: Object.keys(patch).filter((k) => k !== 'updated_at') };
  },
} as const;
