import { services, validLimit, validPause, webRules } from './connection.mjs';

const LEASE_MS = 5000;
const validLimits = limits => limits === undefined || (limits && typeof limits === 'object' &&
  !Array.isArray(limits) && Object.entries(limits).every(([site, seconds]) =>
    services.includes(site) && validLimit(seconds)));

// The protocol stores either a site timer or a section timer, plus independent
// permanent section blocks. Keep the underlying choice separate from the rule
// that the section inherits from its whole site.
const sections = { youtube: 'shorts', instagram: 'reels' };

export function editorChoices(rules) {
  const { youtube, instagram, tiktok, always } = rules;
  const choices = { youtube, instagram, tiktok, always };
  for (const [site, section] of Object.entries(sections)) {
    const timed = rules[site] === section;
    if (timed) choices[site] = 'off';
    choices[section] = rules['block_' + section] ? 'always' : timed ? 'all' : 'off';
  }
  return choices;
}

export function sectionChoice(whole, preference) {
  if (whole === 'always' || preference === 'always') return 'always';
  return whole === 'all' ? 'all' : preference;
}

// The collapsed summary and explanatory text describe the effective rule.
export function siteChoice(site, rules) {
  const section = sections[site];
  if (!section || !rules['block_' + section] || rules[site] === 'always') return rules[site];
  return (rules[site] === 'all' ? 'all_no_' : 'block_') + section;
}

export function siteRules(choices) {
  const { youtube, instagram, tiktok, always } = choices;
  const rules = { youtube, instagram, tiktok, always };
  for (const [site, section] of Object.entries(sections)) {
    if (rules[site] === 'off' && choices[section] === 'all') rules[site] = section;
    rules['block_' + section] = choices[section] === 'always';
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
    this.shared = false;
    this.activeApps = new Set();
    this.data = {
      day: dayAt(now),
      limit: validLimit(stored?.limit) ? stored.limit : 3600,
      used: stored?.day === dayAt(now) && Number.isSafeInteger(stored.used) ?
        Math.max(0, stored.used) : 0,
      pausedIndefinitely: stored?.pausedIndefinitely === true,
      pausedUntil: stored?.pausedIndefinitely !== true && stored?.pausedUntil > now ? stored.pausedUntil : 0,
      rules: webRules(stored?.rules || {}),
      appUsed: {},
    };
    for (const site of services) {
      const used = stored?.appUsed?.[site];
      if (stored?.day === this.data.day && Number.isSafeInteger(used) && used > 0) this.data.appUsed[site] = used;
    }
  }

  advance(now) {
    const data = this.data;
    const today = dayAt(now);
    if (now < this.cursor) this.until = 0;
    if (today !== data.day) {
      data.day = today;
      data.used = 0;
      data.appUsed = {};
      this.cursor = Math.max(this.cursor, new Date(now).setHours(0, 0, 0, 0));
    }
    const start = Math.max(this.cursor, data.pausedUntil);
    const elapsed = data.pausedIndefinitely ? 0 : Math.max(0, Math.min(this.until, now) - start);
    // Lowering the limit never discards time already spent.
    const charge = (used, limit) => used + Math.min(elapsed, Math.max(0, limit * 1000 - used));
    if (this.shared && !data.rules.always) data.used = charge(data.used, data.limit);
    for (const site of this.activeApps) {
      const limit = data.rules.app_limits?.[site];
      if (limit && elapsed) data.appUsed[site] = charge(data.appUsed[site] || 0, limit);
    }
    if (data.pausedUntil <= now) data.pausedUntil = 0;
    this.cursor = now;
  }

  apply(command, now = Date.now()) {
    this.advance(now);
    const data = this.data;
    switch (command.action) {
      case 'read': break;
      case 'pulse':
        this.shared = command.active;
        this.activeApps = new Set(command.active_apps || []);
        this.until = this.shared || this.activeApps.size ? now + LEASE_MS : 0;
        break;
      case 'pause':
        if (!validPause(command.minutes)) throw new Error('invalid');
        data.pausedIndefinitely = command.minutes === -1;
        data.pausedUntil = command.minutes > 0 ? now + command.minutes * 60_000 : 0;
        break;
      case 'save': {
        const { limit_seconds, rules } = command;
        if (!validLimit(limit_seconds) || typeof rules?.always !== 'boolean' || !validLimits(rules.app_limits) ||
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
    const paused = data.pausedIndefinitely || data.pausedUntil > now;
    const app_timers = {};
    for (const [site, limit_seconds] of Object.entries(data.rules.app_limits || {})) {
      const used_seconds = Math.floor((data.appUsed[site] || 0) / 1000);
      const remaining_seconds = Math.max(0, limit_seconds - used_seconds);
      app_timers[site] = { limit_seconds, used_seconds, remaining_seconds,
        blocked: !paused && remaining_seconds === 0 };
    }
    return {
      rules: { ...data.rules },
      app_timers,
      limit_seconds: data.limit,
      used_seconds: used,
      remaining_seconds: remaining,
      paused_until: data.pausedUntil ? Math.floor(data.pausedUntil / 1000) : null,
      paused_indefinitely: data.pausedIndefinitely,
      now: Math.floor(now / 1000),
      blocked: !paused && (data.rules.always || remaining === 0),
    };
  }
}
