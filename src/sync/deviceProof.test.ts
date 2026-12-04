import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deliverToDeviceB, deviceBSees, liveSyncConfigured } from './deviceProof.ts';
import type { Snap } from './snapshot.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function emptyDevice(name: string): Snap {
  return {
    isDemo: false,
    updatedAt: 1,
    family: { id: 'fam', name: 'Martin', createdAt: 1 },
    members: [
      { id: 'a', name: 'Camille', createdAt: 1 },
      { id: 'b', name, createdAt: 1 },
    ],
    links: [],
    events: [],
    invites: [],
    outbox: [],
    retained: [],
  };
}

describe('preuve appareil A vers B', () => {
  it('l’événement créé sur A apparaît sur B après la fusion', () => {
    const deviceB = emptyDevice('Karim');
    const fromA = {
      entity: 'event' as const,
      id: 'evt_garde',
      updatedAt: 50,
      deletedAt: null,
      body: { id: 'evt_garde', title: 'Garde de Léa', date: '2026-12-06', memberIds: ['a', 'lea'], updatedAt: 50 },
    };
    const after = deliverToDeviceB(deviceB, fromA);
    assert.equal(deviceBSees(after, 'evt_garde', 'Garde de Léa'), true);
    assert.equal(deviceB.events.length, 0);
  });

  it('ne contacte pas Supabase tant que l’URL ou la clé est un placeholder', () => {
    assert.equal(liveSyncConfigured('YOUR_SUPABASE_URL', 'YOUR_SUPABASE_ANON_KEY'), false);
    assert.equal(liveSyncConfigured('', 'eyJhbGciOiJIUzI1NiJ9'), false);
    assert.equal(liveSyncConfigured('https://example.supabase.co', 'eyJhbGciOiJIUzI1NiJ9.payload.sig'), true);
    const run = spawnSync(process.execPath, [join(root, 'scripts/sync-ab-proof.mjs')], {
      env: { ...process.env, EXPO_PUBLIC_SUPABASE_URL: 'YOUR_SUPABASE_URL', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'YOUR_SUPABASE_ANON_KEY' },
      encoding: 'utf8',
    });
    assert.equal(run.status, 0);
    assert.match(run.stdout, /non exécutée/);
  });
});
