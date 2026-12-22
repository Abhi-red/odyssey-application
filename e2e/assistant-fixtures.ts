import type { DatabasePool } from '../packages/db/src/index.js';
import { createOrderingService } from '../packages/domain/src/index.js';
import { createAssistantService } from '../packages/assistant/src/index.js';
import { ScriptedModel, tool } from '../tests/helpers/scripted-model.js';

// Only Node-side Playwright setup uses this fixture. The Worker runs its normal
// confirmation path with no model credentials, simulation route, or test mode.
export async function seedAssistantBrowserProposal(pool: DatabasePool) {
  const identity = await pool.query<{ database: string }>(
    'select current_database() as database',
  );
  if (identity.rows[0]?.database !== 'odyssey_test') {
    throw new Error(
      'Assistant browser fixtures require the isolated test database',
    );
  }
  const ordering = createOrderingService({ pool });
  const scope = await ordering.authenticate('demo-restaurant-two');
  const modelAdapter = new ScriptedModel([
    tool('propose_settings', { patch: { deliveryFeeCents: 777 } }),
  ]);
  const assistant = createAssistantService({ pool, modelAdapter });
  for (const proposal of await assistant.listProposals(scope)) {
    if (proposal.status === 'pending')
      await assistant.reject(scope, proposal.id, { rejected: true });
  }
  const before = await ordering.getSettings(scope);
  const baseline = await ordering.updateSettings(scope, {
    expectedVersion: before.version,
    patch: { deliveryFeeCents: 500 },
  });
  const result = await assistant.run(scope, {
    message:
      'Set only the delivery fee to €7.77; prepare a proposal for explicit review.',
  });
  const proposal = result.proposals[0];
  if (
    result.status !== 'confirmation_required' ||
    result.proposals.length !== 1 ||
    !proposal ||
    proposal.status !== 'pending' ||
    proposal.type !== 'settings'
  ) {
    throw new Error(
      'Browser fixture did not create one pending settings proposal',
    );
  }
  if (
    !('patch' in proposal.payload) ||
    proposal.payload.expectedVersion !== baseline.version ||
    Object.keys(proposal.payload.patch).length !== 1 ||
    proposal.payload.patch.deliveryFeeCents !== 777
  ) {
    throw new Error(
      'Browser fixture proposal did not preserve its exact mutation',
    );
  }
  if (Date.parse(proposal.expiresAt) <= Date.now())
    throw new Error('Browser fixture proposal is already expired');
  if ((await ordering.getSettings(scope)).deliveryFeeCents !== 500)
    throw new Error('Proposing a browser fixture changed business state');
}
