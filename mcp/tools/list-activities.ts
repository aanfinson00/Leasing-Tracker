// =============================================================================
// Tool: list_activities
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const PARENT_TYPES = [
  'deal', 'rentroll', 'project', 'building', 'space',
  'dev_project', 'acq_target', 'dispo_listing', 'contact',
] as const;

const ACTIVITY_TYPES = [
  'note', 'email-out', 'email-in', 'call', 'meeting', 'status-change',
] as const;

const argsSchema = z
  .object({
    parent_type: z.enum(PARENT_TYPES).describe('Filter to one parent entity type.').optional(),
    parent_id: z.string().describe('Filter to one parent entity id (text id for deal/rentroll; uuid for others).').optional(),
    since_date: z.string().describe('Only activities on/after this ISO date (YYYY-MM-DD).').optional(),
    type: z.enum(ACTIVITY_TYPES).describe('Filter by activity type (note / email-out / email-in / call / meeting / status-change).').optional(),
    limit: z.number().int().min(1).max(500).describe('Max rows. Default 50, cap 500.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

export const listActivitiesTool = {
  name: 'list_activities',
  description:
    'Read activities (notes / emails / calls / meetings / status changes) across ' +
    'the polymorphic activity log. Filter by parent_type + parent_id to scope to ' +
    'one entity (deal, rent roll row, project, building, space, dev project, acq ' +
    'target, dispo listing, or contact), or by since_date to get recent activity ' +
    'across the portfolio. Returns each activity with date, type, summary, link, ' +
    'author, and metadata.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const limit = Math.min(args.limit ?? 50, 500);
    const sb = getServiceClient();
    let q = sb
      .from('activities')
      .select('*')
      .order('date', { ascending: false })
      .limit(limit);
    if (args.parent_type) q = q.eq('parent_type', args.parent_type);
    if (args.parent_id) q = q.eq('parent_id', args.parent_id);
    if (args.since_date) q = q.gte('date', args.since_date);
    if (args.type) q = q.eq('type', args.type);

    const { data, error } = await q;
    if (error) throw new Error(`list_activities failed: ${error.message}`);
    return { count: data?.length ?? 0, activities: data ?? [] };
  },
} as const;
