import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUSES, label, askRequest, validateAsk, askError, rowView, scheduleInput,
} from '../blocks/approvals/approvals-core.js';

// order 83: a request can name the time of its publish; approved before it, it is scheduled

test('statuses: scheduled (approved, waiting for its time) between pending and approved', () => {
  assert.deepEqual(STATUSES, ['pending', 'scheduled', 'approved', 'rejected', 'stale', 'failed', 'all']);
  assert.equal(label('scheduled', 'de'), 'Freigegeben, geplant');
  assert.equal(label('scheduled', 'en'), 'Approved, scheduled');
});

test('scheduleInput: the time field (datetime-local) as Frankfurt "YYYY-MM-DD HH:MM"; empty is no time', () => {
  assert.equal(scheduleInput('2027-01-06T10:00'), '2027-01-06 10:00');
  assert.equal(scheduleInput(' '), null);
  assert.equal(scheduleInput(''), null);
  assert.equal(scheduleInput('morgen'), undefined, 'not a time');
});

test('validateAsk and askRequest: the time goes with the request only when given', () => {
  assert.deepEqual(validateAsk('/dbg-de/media', 'x', 'de', '2027-01-06T10:00'), { path: '/dbg-de/media', note: 'x', at: '2027-01-06 10:00' });
  assert.deepEqual(validateAsk('/dbg-de/media', 'x', 'de', ''), { path: '/dbg-de/media', note: 'x' });
  assert.equal(validateAsk('/dbg-de/media', '', 'de', 'kaputt').error, 'bad-time');
  assert.deepEqual(JSON.parse(askRequest('/dbg-de/media', 'x', '2027-01-06 10:00').init.body), { path: '/dbg-de/media', note: 'x', at: '2027-01-06 10:00' });
  assert.deepEqual(JSON.parse(askRequest('/dbg-de/media', 'x').init.body), { path: '/dbg-de/media', note: 'x' });
});

test('askError: a time in the past or malformed', () => {
  assert.deepEqual(askError(400, { error: 'bad-time' }, 'de'), { kind: 'bad-time', message: 'Die Zeit muss in der Zukunft liegen (Frankfurter Zeit).' });
  assert.equal(askError(400, { error: 'bad-time' }, 'en').message, 'The time must be in the future (Frankfurt time).');
});

test('rowView: the planned time of a scheduled request, and when it was published', () => {
  const v = rowView({
    id: 3, path: '/dbg-de/media', status: 'scheduled', requestedBy: 'a@x', requestedAt: '2027-01-04T10:00:00Z', publishAt: '2027-01-06T09:00:00Z', decidedBy: 'b@x', decidedAt: '2027-01-05T10:00:00Z',
  }, 'de');
  assert.equal(v.publishAt, '06.01.2027 10:00');
  assert.equal(v.statusLabel, 'Freigegeben, geplant');
  assert.equal(v.links, null, 'not live yet');
  assert.equal(rowView({ id: 1, path: '/dbg-de/x', status: 'pending' }, 'de').publishAt, null);
  const done = rowView({
    id: 3, path: '/dbg-de/media', status: 'approved', publishAt: '2027-01-06T09:00:00Z', publishedAt: '2027-01-06T09:00:20Z',
  }, 'en');
  assert.equal(done.publishedAt, '06.01.2027 10:00');
  assert.ok(done.links);
});
