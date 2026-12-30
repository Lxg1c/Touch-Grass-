import { webRules } from './connection.mjs';

const LEASE_MS = 5000;
const validLimit = seconds => Number.isInteger(seconds) && seconds >= 1 && seconds <= 86400;

// Keep the stored rules and the host protocol unchanged. Only the editor uses
// a single selection for the site's timer and its permanent section block.
const sections = { youtube: 'shorts', instagram: 'reels' };

export function siteChoice(site, rules) {
  const section = sections[site];
  if (!section || !rules['block_' + section] || rules[site] === 'always') return rules[site];
  return (rules[site] === 'all' ? 'all_no_' : 'block_') + section;
}

export function siteRules({ youtube, instagram, tiktok, always }) {
  const rules = { youtube, instagram, tiktok, always };
  for (const [site, section] of Object.entries(sections)) {
    const block = rules[site] === 'block_' + section;
    const combined = rules[site] === 'all_no_' + section;
    rules['block_' + section] = block || combined;
    if (block || combined) rules[site] = combined ? 'all' : 'off';
  }
  return rules;
}

function dayAt(ms) {
  const date = new Date(ms);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');
}

// One instance per extension worker, shared by every tab. Only persist the
// budget, never an active session. A browser restart cannot charge downtime.
export class ProfileBudget {
  constructor(stored, now = Date.now()) {
    this.cursor = now;
    this.until = 0;
    this.data = {
      day: dayAt(now),
      limit: validLimit(stored?.limit) ? stored.limit : 3600,
      used: stored?.day === dayAt(now) && Number.isSafeInteger(stored.used) ?
        Math.max(0, stored.used) : 0,
      pausedUntil: stored?.pausedUntil > now ? stored.pausedUntil : 0,
      rules: webRules(stored?.rules || {}),
    };
  }

  advance(now) {
    const data = this.data;
    const today = dayAt(now);
    if (now < this.cursor) this.until = 0;
    if (today !== data.day) {
      data.day = today;
      data.used = 0;
      this.cursor = Math.max(this.cursor, new Date(now).setHours(0, 0, 0, 0));
    }
    const start = Math.max(this.cursor, data.pausedUntil);
    const elapsed = Math.max(0, Math.min(this.until, now) - start);
    // Lowering the limit never discards time already spent.
    if (!data.rules.always) data.used += Math.min(elapsed, Math.max(0, data.limit * 1000 - data.used));
    if (data.pausedUntil <= now) data.pausedUntil = 0;
    this.cursor = now;
  }

  apply(command, now = Date.now()) {
    this.advance(now);
    const data = this.data;
    switch (command.action) {
      case 'read': break;
      case 'pulse':
        this.until = command.active ? now + LEASE_MS : 0;
        break;
      case 'pause':
        if (![0, 5, 15, 30].includes(command.minutes)) throw new Error('invalid');
        data.pausedUntil = command.minutes ? now + command.minutes * 60_000 : 0;
        break;
      case 'save': {
        const { limit_seconds, rules } = command;
        if (!validLimit(limit_seconds) || typeof rules?.always !== 'boolean' ||
            !['all', 'shorts', 'off', 'always'].includes(rules.youtube) ||
            !['all', 'reels', 'off', 'always'].includes(rules.instagram) ||
            !['all', 'off', 'always'].includes(rules.tiktok) ||
            ![undefined, false, true].includes(rules.block_shorts) ||
            ![undefined, false, true].includes(rules.block_reels)) throw new Error('invalid');
        data.limit = limit_seconds;
        data.rules = webRules(rules);
        break;
      }
      default: throw new Error('invalid');
    }
    const used = Math.floor(data.used / 1000);
    const remaining = Math.max(0, data.limit - used);
    return {
      rules: { ...data.rules },
      limit_seconds: data.limit,
      used_seconds: used,
      remaining_seconds: remaining,
      paused_until: data.pausedUntil ? Math.floor(data.pausedUntil / 1000) : null,
      now: Math.floor(now / 1000),
      blocked: !data.pausedUntil && (data.rules.always || remaining === 0),
    };
  }
}
