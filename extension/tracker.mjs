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

  get active() {
    return [...this.clients.values()].some(Boolean);
  }

  set(client, active) {
    if (this.clients.get(client) === active) return;
    const first = !this.clients.size;
    const fresh = !this.clients.has(client);
    const before = this.active;
    this.clients.set(client, active);
    // Another device can use the last second while an existing tab is open.
    // A previous denial is safe to show immediately. Recheck a prior approval.
    const recheck = fresh && this.decision?.status === 'ok';
    if (this.decision && fresh) client.postMessage(recheck ?
      { ...this.decision, status: 'checking' } : this.decision);
    if (first || before !== this.active || recheck) this.check();
  }

  remove(client) {
    const before = this.active;
    this.clients.delete(client);
    if (!this.clients.size) this.decision = null;
    if (!this.clients.size || before !== this.active) this.check();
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
    this.sentActive = this.active;
    const result = await this.pulse(this.sentActive, previous).catch(error =>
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
      try { client.postMessage(result); } catch { /* disconnect removes it */ }
    }
    this.timer = setTimeout(() => this.check(), 2000);
  }
}
