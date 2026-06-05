// =============================================================================
// Tool: add_activity
// Polymorphic — attach an activity to any of the 9 parent types the
// activities.parent_type check constraint allows.
// =============================================================================

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const ACTIVITY_TYPES = [
  'note',
  'email-out',
  'email-in',
  'call',
  'meeting',
  'status-change',
] as const;

const PARENT_TYPES = [
  'deal',
  'rentroll',
  'project',
  'building',
  'space',
  'dev_project',
  'acq_target',
  'dispo_listing',
  'contact',
] as const;

type ParentType = (typeof PARENT_TYPES)[number];

// Per parent type: which table to validate the id against, and which
// column to echo back as a display label. `null` displayCol = id-only echo.
const PARENT_TABLES: Record<ParentType, { table: string; displayCol: string | null }> = {
  deal: { table: 'deals', displayCol: 'deal_name' },
  rentroll: { table: 'rent_roll', displayCol: 'tenant_name' },
  project: { table: 'projects', displayCol: 'name' },
  building: { table: 'buildings', displayCol: 'name' },
  space: { table: 'spaces', displayCol: 'code' },
  dev_project: { table: 'development_projects', displayCol: 'project_name' },
  acq_target: { table: 'acquisition_targets', displayCol: 'target_name' },
  dispo_listing: { table: 'disposition_listings', displayCol: 'asset_name' },
  contact: { table: 'contacts', displayCol: 'company_name' },
};

const argsSchema = z
  .object({
    parentType: z.enum(PARENT_TYPES).describe('Which kind of record this activity attaches to.'),
    parentId: z.string().describe('DB uuid of the parent record. Use the appropriate list_* tool to find it.'),
    summary: z.string().min(1).describe('The activity body. Required.'),
    type: z.enum(ACTIVITY_TYPES).describe('Defaults to "note".').optional(),
    date: z.string().describe('ISO YYYY-MM-DD. Defaults to today.').optional(),
    link: z.string().describe('Optional URL (e.g. Gmail thread, Teams message).').optional(),
    author: z.string().describe('Free-text byline. Defaults to "MCP · <tokenName>".').optional(),
    metadata: z.record(z.string(), z.unknown()).describe('Optional structured payload (e.g. extracted email headers, call transcript ref).').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

export const addActivityTool = {
  name: 'add_activity',
  description:
    'Append an activity entry to any entity\'s journal — deals, rent_roll, ' +
    'projects, buildings, spaces, dev_projects, acquisition targets, disposition ' +
    'listings, or contacts. Use for call summaries, meeting notes, email logs. ' +
    'For minor "what\'s the status now" field changes, prefer the entity\'s update_* ' +
    'tool with notes/currentSummary instead.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, token: AuthedToken) {
    const sb = getServiceClient();
    const meta = PARENT_TABLES[args.parentType];

    const selectCols = meta.displayCol ? `id, ${meta.displayCol}` : 'id';
    const { data: parent, error: parentErr } = await sb
      .from(meta.table)
      .select(selectCols)
      .eq('id', args.parentId)
      .maybeSingle();
    if (parentErr) throw new Error(`Parent lookup failed (${args.parentType}): ${parentErr.message}`);
    if (!parent) throw new Error(`No ${args.parentType} with id "${args.parentId}".`);

    const row = {
      id: randomUUID(),
      parent_type: args.parentType,
      parent_id: args.parentId,
      date: args.date ?? new Date().toISOString().slice(0, 10),
      type: args.type ?? 'note',
      summary: args.summary.trim(),
      link: args.link ?? null,
      author: args.author ?? `MCP · ${token.name}`,
      metadata: args.metadata ?? {},
    };

    const { data, error } = await sb.from('activities').insert(row).select('*').single();
    if (error) throw new Error(`Activity insert failed: ${error.message}`);

    const parentRow = parent as unknown as Record<string, unknown>;
    const parentName = meta.displayCol ? (parentRow[meta.displayCol] as string | null) ?? null : null;
    return {
      ok: true,
      activity: data,
      parent: { type: args.parentType, id: args.parentId, name: parentName },
    };
  },
} as const;
