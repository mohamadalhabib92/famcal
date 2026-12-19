import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LAUNCH_ABORT_CALLS, startupAborts, startupCallList } from './guard.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

describe('fumée de démarrage', () => {
  it('ne provoque pas un signal 6 : aucun appel void de push au lancement', () => {
    const calls = startupCallList();
    const seen: string[] = [];
    for (const call of calls) {
      if ((LAUNCH_ABORT_CALLS as readonly string[]).includes(call)) {
        const error = new Error(`uncaught NSException in performVoidMethodInvocation: ${call}`);
        (error as Error & { signal: number }).signal = 6;
        throw error;
      }
      seen.push(call);
    }
    assert.equal(startupAborts(calls), false);
    assert.deepEqual(seen, ['read-permission']);
    assert.equal(calls.includes('registerForRemoteNotifications'), false);
    assert.equal(calls.includes('getDevicePushTokenAsync'), false);
  });

  it('le chemin de lancement n’importe pas le baril qui enregistre le push', () => {
    const files = ['src/notifications/run.ts', 'src/components/FamilyServices.tsx', 'src/app/_layout.tsx'];
    for (const file of files) {
      const source = readFileSync(join(root, file), 'utf8');
      assert.equal(source.includes("from 'expo-notifications'"), false, file);
      assert.equal(source.includes('getDevicePushTokenAsync'), false, file);
      assert.equal(source.includes('registerForRemoteNotifications'), false, file);
    }
  });
});
