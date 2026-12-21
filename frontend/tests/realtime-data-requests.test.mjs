import test from 'node:test';
import assert from 'node:assert/strict';
import {
  invalidatePendingDataRequests,
  sharePendingDataRequest,
} from '../src/lib/sharedDataRequest.ts';

test('concurrent reads share one load and completed reads are not cached', async () => {
  let calls = 0;
  let resolve;
  const load = () => {
    calls += 1;
    return new Promise((done) => { resolve = done; });
  };
  const first = sharePendingDataRequest('orders', load);
  const second = sharePendingDataRequest('orders', load);
  assert.equal(first, second);
  resolve(['order']);
  assert.deepEqual(await second, ['order']);
  const third = sharePendingDataRequest('orders', load);
  assert.equal(calls, 2);
  resolve([]);
  await third;
});

test('an update starts a fresh read even when an older read is pending', async () => {
  let resolve;
  const old = sharePendingDataRequest('rooms', () => new Promise((done) => { resolve = done; }));
  invalidatePendingDataRequests();
  const fresh = sharePendingDataRequest('rooms', async () => 'new');
  assert.notEqual(old, fresh);
  assert.equal(await fresh, 'new');
  resolve('old');
  assert.equal(await old, 'new');
});

test('failed reads are released for retry', async () => {
  await assert.rejects(sharePendingDataRequest('notifications', async () => { throw new Error('offline'); }));
  assert.equal(await sharePendingDataRequest('notifications', async () => 'ok'), 'ok');
});

test('scoped invalidation leaves unrelated pending reads intact', async () => {
  let resolveRooms;
  let resolveDishes;
  const rooms1 = sharePendingDataRequest('hotel-inventory:grand-adp', () => new Promise((done) => { resolveRooms = done; }));
  const dishes1 = sharePendingDataRequest('hotel-dishes:grand-adp:false', () => new Promise((done) => { resolveDishes = done; }));

  invalidatePendingDataRequests(['hotel-dishes:']);

  const rooms2 = sharePendingDataRequest('hotel-inventory:grand-adp', async () => 'new-rooms');
  const dishes2 = sharePendingDataRequest('hotel-dishes:grand-adp:false', async () => 'new-dishes');

  assert.equal(rooms1, rooms2);
  assert.notEqual(dishes1, dishes2);
  assert.equal(await dishes2, 'new-dishes');
  resolveRooms('current-rooms');
  resolveDishes('stale-dishes');
  assert.equal(await rooms1, 'current-rooms');
  assert.equal(await dishes1, 'new-dishes');
});
