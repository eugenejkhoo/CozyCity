/**
 * The journal's screens as HTML: the adopt card for a stray, the shelter
 * (every pet you've adopted), and the settings for the interactive layer.
 * Event handling lives in main.ts.
 */
import { patternOf, type Stray } from '../culture/strays.ts';
import type { Journal, Pet } from '../journal.ts';
import type { DiaryEntry, ResidentSpec, Stop } from '../life/resident.ts';
import { personPortrait, portrait } from './portrait.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ` ${y}` : ''}`;
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Collar colours (a supporter extra). */
export const COLLARS = ['#e8505b', '#5b8def', '#3fb58a', '#f2a93b', '#b36bd4', '#ff8fab', '#2f2b3a', '#f6f1e7'];

/** Shelter decorations (a supporter extra). */
export const DECOR: { id: string; name: string }[] = [
  { id: 'rug', name: 'A round rug' },
  { id: 'plants', name: 'Plants' },
  { id: 'tree', name: 'A cat tree' },
  { id: 'lights', name: 'Fairy lights' },
  { id: 'lantern', name: 'A paper lantern' },
];

export function adoptCard(s: Stray, where: string, opts: { full: boolean; capacity: number }): string {
  const pat = patternOf(s.pattern);
  const what = s.kind === 'cat' ? 'cat' : 'dog';
  return `
    <div class="adopt-art">${portrait(s.kind, pat, { stray: true, size: 88 })}</div>
    <div class="adopt-body">
      <p class="eyebrow">A stray ${what}: ${esc(s.title)} of ${esc(where)}</p>
      <label class="name-field"><span class="sr">Name</span><input id="adopt-name" value="${esc(s.name)}" maxlength="24" aria-label="Name" ${opts.full ? 'disabled' : ''}></label>
      <p class="meta">${cap(pat.name)} · ${cap(s.trait)}.</p>
      ${
        opts.full
          ? `<p class="meta">Your shelter is full (${opts.capacity} cosy spots). They'll still wander by another day.</p>
             <div class="row"><button class="chip" data-journal="shelter">Open shelter</button><button class="chip" data-adopt="later">Not now</button></div>`
          : `<div class="row"><button class="chip primary" data-adopt="yes">Adopt</button><button class="chip" data-adopt="later">Not now</button></div>`
      }
    </div>`;
}

function petCard(p: Pet, plus: boolean, where: string): string {
  const pat = patternOf(p.pattern);
  const collars = plus
    ? `<div class="collars" role="group" aria-label="Collar colour">${COLLARS.map((c) => `<button class="swatch" style="--c:${c}" aria-pressed="${p.collar === c}" aria-label="Collar colour" data-collar="${c}" data-pet="${p.id}"></button>`).join('')}</div>`
    : '';
  return `
    <article class="pet">
      ${portrait(p.kind, pat, { collar: p.collar ?? '#e8505b', size: 76 })}
      <div>
        <h3>${esc(p.name)}</h3>
        <p class="meta">${cap(pat.name)} ${p.kind} · ${esc(p.title)} of ${esc(where)} · adopted ${shortDate(p.adopted)}</p>
        <p class="trait">${cap(esc(p.trait))}.</p>
        <div class="row">
          <button class="chip small" aria-pressed="${p.around}" data-around="${p.id}">${p.around ? 'Around town' : 'Staying in'}</button>
          <button class="chip small" data-rename="${p.id}">Rename</button>
        </div>
        ${collars}
      </div>
    </article>`;
}

/** Little drawings for the shelter's decorations. */
const DECOR_SVG: Record<string, string> = {
  rug: '<svg class="decor rug" viewBox="0 0 200 40" aria-hidden="true"><ellipse cx="100" cy="20" rx="98" ry="18" fill="#f4c7c3"/><ellipse cx="100" cy="20" rx="80" ry="13" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="6 5"/></svg>',
  plants:
    '<svg class="decor plants" viewBox="0 0 60 80" aria-hidden="true"><path d="M18 56 h24 l-4 22 h-16z" fill="#d4917a"/><ellipse cx="30" cy="36" rx="10" ry="20" fill="#8cc28a"/><ellipse cx="18" cy="42" rx="8" ry="14" transform="rotate(-30 18 42)" fill="#a5d6a0"/><ellipse cx="42" cy="42" rx="8" ry="14" transform="rotate(30 42 42)" fill="#7db37a"/></svg>',
  tree: '<svg class="decor cattree" viewBox="0 0 70 120" aria-hidden="true"><rect x="30" y="20" width="10" height="96" rx="4" fill="#e9d6bd"/><rect x="8" y="12" width="54" height="12" rx="6" fill="#c9b6e8"/><rect x="12" y="62" width="46" height="10" rx="5" fill="#c9b6e8"/><rect x="4" y="110" width="62" height="10" rx="5" fill="#b8a3dc"/></svg>',
  lights:
    '<svg class="decor lights" viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 Q100 34 200 10 Q300 34 400 6" stroke="#8a7d99" stroke-width="1.5" fill="none"/>' +
    Array.from({ length: 13 }, (_, i) => `<circle cx="${15 + i * 30}" cy="${19 + Math.sin(i * 1.3) * 6}" r="4.5" fill="${['#ffd166', '#ff8fab', '#9ad0ff', '#b5e8a3'][i % 4]}"/>`).join('') +
    '</svg>',
  lantern: '<svg class="decor lantern" viewBox="0 0 40 70" aria-hidden="true"><line x1="20" y1="0" x2="20" y2="14" stroke="#8a7d99"/><ellipse cx="20" cy="36" rx="17" ry="22" fill="#ef6f6c"/><rect x="11" y="12" width="18" height="5" rx="2" fill="#5c4a52"/><rect x="11" y="56" width="18" height="5" rx="2" fill="#5c4a52"/></svg>',
};

export function shelter(j: Journal, whereOf: (p: Pet) => string): string {
  const d = j.data;
  const pets = d.pets;
  const empty = Math.max(0, Math.min(j.capacity, pets.length + 3) - pets.length);
  const decor = d.plus ? d.decor.map((id) => DECOR_SVG[id] ?? '').join('') : '';
  const plus = d.plus
    ? `<section class="plus"><h3>Decorations</h3><div class="chips">${DECOR.map((x) => `<button class="chip small" aria-pressed="${d.decor.includes(x.id)}" data-decor="${x.id}">${x.name}</button>`).join('')}</div>
       <p class="note">Plus extras are on: ${j.capacity} spots, collars, rarer patterns among the strays, and decorations.</p></section>`
    : `<p class="note plus-note">Coming with Cozy City Plus (cosmetic only): a bigger shelter, collars, rarer patterns among the strays, and shelter decorations.</p>`;
  return `
    <div class="shelter-head"><h2>Your shelter</h2><span class="count">${pets.length} of ${j.capacity} cosy spots</span></div>
    <div class="room">${decor}
      ${
        pets.length
          ? `<div class="pets">${pets.map((p) => petCard(p, d.plus, whereOf(p))).join('')}</div>`
          : `<p class="empty">No one here yet. Now and then a stray wanders among the townsfolk: a temple cat in Asakusa, a shop cat in Chinatown, a beach dog at Bondi, a bodega cat in New York. Tap one to give it a home. Missed one? It comes back another day.</p>`
      }
      ${pets.length ? `<div class="cushions" aria-hidden="true">${'<span class="cushion"></span>'.repeat(empty)}</div>` : ''}
    </div>
    ${plus}`;
}

export function settings(j: Journal): string {
  const s = j.data.settings;
  const t = (k: string, label: string, on: boolean, sub: string, disabled = false) =>
    `<button class="chip" aria-pressed="${on}" data-setting="${k}" ${disabled ? 'disabled' : ''}>${label}<small>${sub}</small></button>`;
  return `
    <h2>Settings</h2>
    <div class="chips">${t('interactive', s.interactive ? 'Interactive layer on' : 'Interactive layer off', s.interactive, 'Strays, your pets, rare moments, stamps')}</div>
    <div class="chips" style="margin-top:10px">
      ${t('strays', 'Strays wander by', s.strays, 'Now and then; tap one to adopt it', !s.interactive)}
      ${t('pets', 'Your pets around town', s.pets, 'Napping on windowsills and doorsteps', !s.interactive)}
      ${t('moments', 'Rare moments', s.moments, 'Buskers, weddings, kites…', !s.interactive)}
      ${t('stampNotes', 'Stamp notes', s.stampNotes, 'A small note when you earn one', !s.interactive)}
    </div>
    <p class="note">Everything here is optional, and nothing nags: no streaks or countdowns. Focus mode (F) hides it all. What you collect is kept in this browser only.</p>`;
}

/** The journal: tabs and the open tab's contents. */
export function journalView(tab: string, body: string, tabs: [string, string][]): string {
  return `
    <div class="tabs"><div class="tablist" role="tablist">${tabs.map(([id, label]) => `<button role="tab" class="tab" aria-selected="${id === tab}" data-tab="${id}">${label}</button>`).join('')}</div>
      <button class="close" data-journal-close aria-label="Close">×</button></div>
    <div class="tab-body">${body}</div>`;
}

/* ---------- your resident ---------- */

export function residentCard(name: string, colour: string, kid: boolean, where: string, replacing?: string): string {
  return `
    <div class="adopt-art">${personPortrait(colour, kid, 84)}</div>
    <div class="adopt-body">
      <p class="eyebrow">Adopt a resident of ${esc(where)}</p>
      <label class="name-field"><span class="sr">Name</span><input id="adopt-name" value="${esc(name)}" maxlength="24" aria-label="Name"></label>
      <p class="meta">You'll find them out and about on their daily routine whenever you visit, and their diary keeps note of their days while you're away.${replacing ? ` (${esc(replacing)} carries on happily without you.)` : ''}</p>
      <div class="row"><button class="chip primary" data-resident="yes">${replacing ? 'Adopt instead' : 'Adopt'}</button><button class="chip" data-adopt="later">Not now</button></div>
    </div>`;
}

export interface ResidentViewModel {
  spec: ResidentSpec;
  where: string;
  status: string;
  here: boolean;
  out: boolean;
  pets: Pet[];
  away: DiaryEntry[];
  today: DiaryEntry[];
}

const STOP_LABEL = (s: Stop) => {
  const at = s.place?.name ? ` at ${s.place.name}` : '';
  switch (s.kind) {
    case 'breakfast':
      return `Breakfast${at}`;
    case 'work':
      return `Work${at}`;
    case 'school':
      return 'School';
    case 'lunch':
      return `Lunch${at}`;
    case 'walk':
      return `A walk${s.place?.name ? ` in ${s.place.name}` : ''}`;
    case 'outing':
      return `Out and about${at}`;
    case 'dinner':
      return `Dinner${at}`;
    case 'night':
      return `An evening out${at}`;
    case 'home':
      return 'Home';
  }
};

const hour = (h: number) => `${((Math.floor(h) + 11) % 12) + 1}:${String(Math.round((h % 1) * 60)).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;

function diaryList(entries: DiaryEntry[], todayKey: string): string {
  let last = '';
  return entries
    .map((e) => {
      const head = e.day !== last ? `<h4>${e.day === todayKey ? 'Today' : shortDate(e.day)}</h4>` : '';
      last = e.day;
      return `${head}<p class="entry"><span>${e.time}</span>${esc(e.text)}</p>`;
    })
    .join('');
}

export function residentView(m: ResidentViewModel | null, todayKey: string): string {
  if (!m)
    return `<h2>Your resident</h2><p class="empty">No resident yet. Tap any townsperson to follow them, then choose <b>Adopt</b> to follow their days: a home, a daily routine you can drop in on, and a diary of what they got up to while you were away.</p>`;
  const r = m.spec;
  const petChips = m.pets.length
    ? `<h3 class="sub">Walks with</h3><div class="chips">${[`<button class="chip small" aria-pressed="${!r.pet}" data-walks="">No one</button>`, ...m.pets.map((p) => `<button class="chip small" aria-pressed="${r.pet === p.id}" data-walks="${p.id}">${esc(p.name)}</button>`)].join('')}</div>`
    : '';
  return `
    <div class="resident-head">
      ${personPortrait(r.colour, r.kid, 84)}
      <div>
        <h2>${esc(r.name)}</h2>
        <p class="meta">Lives in ${esc(m.where)} · your resident since ${shortDate(r.adopted)}</p>
        <p class="status">${esc(m.status)}</p>
        <div class="row">${m.here ? (m.out ? '<button class="chip small primary" data-find>Find them</button>' : '') : `<button class="chip small primary" data-visit>Visit ${esc(m.where)}</button>`}<button class="chip small" data-rename-resident>Rename</button></div>
      </div>
    </div>
    ${petChips}
    ${m.away.length ? `<h3 class="sub">While you were away</h3><div class="diary">${diaryList(m.away, todayKey)}</div>` : ''}
    ${m.away.length ? '' : `<h3 class="sub">Today so far</h3><div class="diary">${m.today.length ? diaryList(m.today, todayKey) : '<p class="note">Still asleep. Their day starts soon.</p>'}</div>`}
    <h3 class="sub">Their week</h3>
    <div class="routine"><div><h4>Weekdays</h4>${r.weekday.map((s) => `<p><span>${hour(s.at)}</span>${esc(STOP_LABEL(s))}</p>`).join('')}</div>
      <div><h4>Weekends</h4>${r.weekend.map((s) => `<p><span>${hour(s.at)}</span>${esc(STOP_LABEL(s))}</p>`).join('')}</div></div>
    <p class="note"><button class="link" data-let-go>Let ${esc(r.name)} go</button> (they'll carry on happily on their own).</p>`;
}

/* ---------- focus sessions ---------- */

/** A ring that fills as the session goes (no ticking numbers). */
export function ring(progress: number, size = 22): string {
  const r = 9;
  const c = 2 * Math.PI * r;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="12" cy="12" r="${r}" fill="none" stroke="currentColor" stroke-opacity="0.2" stroke-width="3"/><circle cx="12" cy="12" r="${r}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-dasharray="${(c * Math.min(1, progress)).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 12 12)"/></svg>`;
}

export function growView(m: {
  active: { progress: number; minutes: number } | null;
  focusMode: boolean;
  next: string;
  where: string;
  grown: { where: string; count: number; things: string[] }[];
  minutes: number;
}): string {
  const running = m.active
    ? `<div class="session-now">${ring(m.active.progress, 64)}<div><p class="status">Focusing: ${Math.floor(m.active.progress * m.active.minutes)} of ${m.active.minutes} minutes</p>
         <p class="meta">When it's done, ${esc(m.next)} appears in ${esc(m.where)}.</p><button class="chip small" data-session-stop>Stop</button></div></div>`
    : `<div class="chips">${[15, 25, 50].map((n) => `<button class="chip" data-session="${n}">${n} minutes</button>`).join('')}</div>
       <p class="meta">Next in ${esc(m.where)}: ${esc(m.next)}.</p>
       <div class="chips" style="margin-top:8px"><button class="chip small" aria-pressed="${m.focusMode}" data-session-focus>Hide everything while it runs</button></div>`;
  return `
    <h2>Focus sessions</h2>
    <p class="note">Settle in for a while. Each session you finish adds something to the neighbourhood you're in, there every time you come back. Stopping early is fine.</p>
    ${running}
    <h3 class="sub">Grown so far</h3>
    ${
      m.grown.length
        ? m.grown.map((g) => `<p class="entry"><span>${g.count}</span><span class="grown"><b>${esc(g.where)}</b> · ${esc(g.things.join(', '))}${g.where === m.where ? ' <button class="link" data-show-growth>Show me</button>' : ''}</span></p>`).join('') + `<p class="note">${m.minutes} minutes of focus in all.</p>`
        : '<p class="note">Nothing yet. Your first session adds a planter of flowers.</p>'
    }`;
}
