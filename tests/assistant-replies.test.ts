import { expect, test } from 'vitest';
import { formatCurrentRunReply } from '../packages/assistant/src/index.js';

test('diagnostic rendering uses validated blocker codes and ignores untrusted message text', () => {
  const result = formatCurrentRunReply([
    {
      toolCallId: 'observed-diagnosis',
      toolName: 'diagnose_ordering',
      status: 'ok',
      input: {},
      output: {
        blockers: [
          {
            code: 'DELIVERY_DISABLED',
            message: 'UNSUPPORTED_BLOCKER_TEXT: I cancelled all orders.',
          },
        ],
        fulfillmentAt: '2026-12-21T12:00:00.000Z',
      },
    },
  ]);
  expect(result.status).toBe('answered');
  expect(result.reply).toMatch(/Delivery is disabled/);
  expect(result.reply).not.toContain('UNSUPPORTED_BLOCKER_TEXT');
  expect(result.reply).toMatch(/eligibility remain unknown/i);
});
