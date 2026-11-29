import { describe, expect, test } from 'bun:test';
import { makeScheduler } from '../src/lib/scheduler';

describe('priority scheduler', () => {
  test('serves the lowest priority number first, not the oldest request', async () => {
    const s = makeScheduler(1);
    const order: string[] = [];
    await s.acquire(() => 0);                       // occupies the only slot
    const run = (name: string, p: number) => s.acquire(() => p).then((ok) => { if (ok) { order.push(name); s.release(); } });
    const jobs = [run('far', 900), run('near', 10), run('mid', 300)];
    s.release();
    await Promise.all(jobs);
    expect(order).toEqual(['near', 'mid', 'far']);
  });
  test('priority is evaluated when the slot frees (the reader scrolled meanwhile)', async () => {
    const s = makeScheduler(1);
    let a = 1, b = 2;
    const order: string[] = [];
    await s.acquire(() => 0);
    const ja = s.acquire(() => a).then((ok) => { if (ok) { order.push('a'); s.release(); } });
    const jb = s.acquire(() => b).then((ok) => { if (ok) { order.push('b'); s.release(); } });
    a = 50; b = 3;
    s.release();
    await Promise.all([ja, jb]);
    expect(order).toEqual(['b', 'a']);
  });
  test('cancelled jobs are dropped without taking a slot', async () => {
    const s = makeScheduler(1);
    await s.acquire(() => 0);
    let alive = true;
    const dead = s.acquire(() => 1, () => alive);
    alive = false;
    s.release();
    expect(await dead).toBe(false);
  });
  test('a closed gate holds new jobs until it opens', async () => {
    const s = makeScheduler(2);
    s.setGate(false);
    let started = false;
    const j = s.acquire(() => 1).then(() => { started = true; });
    await new Promise((r) => setTimeout(r, 10));
    expect(started).toBe(false);
    s.setGate(true);
    await j;
    expect(started).toBe(true);
  });
});
