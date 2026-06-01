// =============================================================================
// Tool: get_scenario
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    id: z.string().uuid().describe('Scenario UUID. Get from list_scenarios.'),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

export const getScenarioTool = {
  name: 'get_scenario',
  description:
    'Fetch one UW scenario by id. Returns the full inputs / globals / results ' +
    'JSON blobs. Use after list_scenarios to drill into the specific row.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from('scenarios')
      .select('*')
      .eq('id', args.id)
      .maybeSingle();
    if (error) throw new Error(`get_scenario failed: ${error.message}`);
    if (!data) throw new Error(`scenario ${args.id} not found`);
    return { scenario: data };
  },
} as const;
