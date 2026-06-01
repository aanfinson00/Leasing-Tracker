// =============================================================================
// Tool: update_tax_appeal
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    id: z.string().uuid().describe('UUID of the property tax appeal.'),
    status: z.string().describe('Considering / Filed / Under Review / Hearing Scheduled / Settled / Withdrawn / Lost').optional(),
    proposed_value: z.number().nullable().optional(),
    market_value: z.number().nullable().optional(),
    final_assessed_value: z.number().nullable().optional(),
    estimated_savings: z.number().nullable().optional(),
    filed_date: z.string().describe('YYYY-MM-DD').nullable().optional(),
    hearing_date: z.string().describe('YYYY-MM-DD').nullable().optional(),
    resolution_date: z.string().describe('YYYY-MM-DD').nullable().optional(),
    consultant_name: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

const MAP: Record<string, string> = {
  status: 'status',
  proposed_value: 'proposed_value',
  market_value: 'market_value',
  final_assessed_value: 'final_assessed_value',
  estimated_savings: 'estimated_savings',
  filed_date: 'filed_date',
  hearing_date: 'hearing_date',
  resolution_date: 'resolution_date',
  consultant_name: 'consultant_name',
  notes: 'notes',
};

export const updateTaxAppealTool = {
  name: 'update_tax_appeal',
  description:
    'Patch a property tax appeal. Common flows: flip status (Filed → Hearing ' +
    'Scheduled → Settled), update valuation values as the case develops, set ' +
    'resolution_date when closed. Only fields you pass are touched.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const [key, col] of Object.entries(MAP)) {
      if (key in args) patch[col] = (args as Record<string, unknown>)[key];
    }
    if (Object.keys(patch).length === 1) {
      throw new Error('update_tax_appeal: no fields to update');
    }
    // Auto-set resolution_date when status flips to a terminal state and the
    // user didn't pass one explicitly.
    if (
      ['Settled', 'Withdrawn', 'Lost'].includes(patch.status as string) &&
      !('resolution_date' in patch)
    ) {
      patch.resolution_date = new Date().toISOString().slice(0, 10);
    }
    const sb = getServiceClient();
    const { data, error } = await sb
      .from('property_tax_appeals')
      .update(patch)
      .eq('id', args.id)
      .select('*')
      .single();
    if (error) throw new Error(`update_tax_appeal failed: ${error.message}`);
    if (!data) throw new Error(`property_tax_appeal ${args.id} not found`);
    return { updated: data, patched_fields: Object.keys(patch).filter((k) => k !== 'updated_at') };
  },
} as const;
