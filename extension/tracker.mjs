import { forSite } from './connection.mjs';

// Ports are restricted to these domains by the worker. Use only the service
// name for local aggregation. Never include a path in activity reports.
export function service(client) {
  return client.sender?.url?.match(/^https:\/\/(?:[\w-]+\.)*(youtube|instagram|tiktok)(?:-nocookie)?\.com\//i)?.[1]?.toLowerCase();
}

// One worker handles every tab and embedded frame in this browser profile.
// Keep one request in flight so that a late 'playing' pulse cannot race a stop.
export class Tracker {
  clients = new Map();
  busy = false;
  pending = false;
  sentActive = false;
  timer = null;
  decision = null;

  constructor(pulse) {
    this.pulse = pulse;
  }

  get activeSites() {
    const active = new Set();
    for (const [client, playing] of this.clients) if (playing) active.add(service(client) || 'shared');
    return [...active].sort();
  }

  set(client, active) {
    if (this.clients.get(client) === active) return;
    const first = !this.clients.size;
    const fresh = !this.clients.has(client);
    const before = this.activeSites.join();
    this.clients.set(client, active);
    // Another device can use the last second while an existing tab is open.
    // A previous denial is safe to show immediately. Recheck a prior approval.
    const page = fresh && forSite(this.decision, service(client));
    const recheck = page?.status === 'ok';
    if (page) client.postMessage(recheck ? { ...page, status: 'checking' } : page);
    if (first || before !== this.activeSites.join() || recheck) this.check();
  }

  remove(client) {
    const before = this.activeSites.join();
    this.clients.delete(client);
    if (!this.clients.size) this.decision = null;
    if (!this.clients.size || before !== this.activeSites.join()) this.check();
  }

  async check() {
    clearTimeout(this.timer);
    if (this.busy) {
      this.pending = true;
      return;
    }
    if (!this.clients.size && !this.sentActive) {
      this.decision = null;
      return;
    }
    this.busy = true;
    const previous = this.sentActive;
    const sites = this.activeSites;
    this.sentActive = sites.length > 0;
    const result = await this.pulse(this.sentActive, previous, sites).catch(error =>
      error.message === 'token' ? 'token' : 'network');
    this.busy = false;
    if (this.pending) {
      this.pending = false;
      return this.check();
    }
    if (!this.clients.size) {
      this.decision = null;
      return;
    }
    this.decision = result;
    // Ports can disappear before their disconnect callback runs.
    for (const client of this.clients.keys()) {
      try { client.postMessage(forSite(result, service(client))); } catch { /* disconnect removes it */ }
    }
    this.timer = setTimeout(() => this.check(), 2000);
  }
}
