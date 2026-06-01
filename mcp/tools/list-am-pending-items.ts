// =============================================================================
// Tool: list_am_pending_items
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    status: z.string().describe('Filter by status (Open / In Progress / Waiting / Done / Cancelled).').optional(),
    item_type: z.string().describe('Filter by item type (Deliverable / Construction Followup / Tenant Request / Building Monitoring / etc.).').optional(),
    owner: z.string().describe('Filter by owner name (case-insensitive substring).').optional(),
    open_only: z.boolean().describe('If true (default), include only Open / In Progress / Waiting items.').optional(),
    due_within_days: z.number().int().min(0).max(365).describe('Show items due in next N days (omit for any).').optional(),
    limit: z.number().int().min(1).max(500).describe('Max rows. Default 100, cap 500.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

const OPEN_STATUSES = ['Open', 'In Progress', 'Waiting'];

export const listAmPendingItemsTool = {
  name: 'list_am_pending_items',
  description:
    'List Asset Management pending items. Default filter open_only=true (Open ' +
    '/ In Progress / Waiting). Optional filters: status (specific), item_type ' +
    '(Deliverable / Construction Followup / Tenant Request / etc.), owner ' +
    '(substring), due_within_days. Sorted by due_date ascending so most-urgent ' +
    'surface first; null due dates last.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const limit = Math.min(args.limit ?? 100, 500);
    const openOnly = args.open_only ?? true;
    const sb = getServiceClient();
    let q = sb
      .from('am_pending_items')
      .select('*')
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(limit);

    if (args.status) q = q.eq('status', args.status);
    else if (openOnly) q = q.in('status', OPEN_STATUSES);
    if (args.item_type) q = q.eq('item_type', args.item_type);
    if (args.owner) q = q.ilike('owner', `%${args.owner}%`);
    if (args.due_within_days != null) {
      const horizon = new Date();
      horizon.setDate(horizon.getDate() + args.due_within_days);
      q = q.lte('due_date', horizon.toISOString().slice(0, 10));
    }

    const { data, error } = await q;
    if (error) throw new Error(`list_am_pending_items failed: ${error.message}`);
    return { count: data?.length ?? 0, items: data ?? [] };
  },
} as const;
