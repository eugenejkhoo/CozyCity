/**
 * What you've collected, kept in this browser: adopted pets, stamps, your
 * resident, focus sessions, and which strays you've met (so a missed stray
 * comes back another day, not the same day). Syncing across devices would
 * need accounts; for now it's local, and it never leaves the browser.
 */
import type { PetKind } from './culture/strays.ts';
import type { ResidentSpec } from './life/resident.ts';

export interface Pet {
  /** The stray's id (one of each). */
  id: string;
  kind: PetKind;
  name: string;
  pattern: string;
  trait: string;
  /** Where you found them: city and neighbourhood ids, and "the temple cat". */
  city: string;
  area: string;
  title: string;
  /** ISO date adopted. */
  adopted: string;
  /** Supporter extra: a collar colour. */
  collar?: string;
  /** Shown napping around the neighbourhoods. */
  around: boolean;
}

export interface Settings {
  /** The whole interactive layer (strays, your pets, rare moments, stamp notes). */
  interactive: boolean;
  strays: boolean;
  pets: boolean;
  moments: boolean;
  stampNotes: boolean;
}

export interface JournalData {
  v: 1;
  pets: Pet[];
  /** Stray id → the day it was last seen (so it comes back another day). */
  met: Record<string, string>;
  /** Stamp id → ISO date earned. */
  stamps: Record<string, string>;
  settings: Settings;
  /** Supporter extras (cosmetic only). There are no payments yet: switched on locally. */
  plus: boolean;
  /** Shelter decorations chosen (supporter extra). */
  decor: string[];
  /** The townsperson you adopted, and when you last looked in (ms since epoch), for their diary. */
  resident?: ResidentSpec | null;
  lastSeen?: number;
  /** Focus sessions: how many finished in each neighbourhood, minutes in all, the one running, and whether to hide everything while it runs. */
  sessions: Sessions;
}

export interface Sessions {
  done: Record<string, number>;
  minutes: number;
  active: { start: number; minutes: number } | null;
  focusMode: boolean;
}

export const FREE_SHELTER = 12;
export const PLUS_SHELTER = 40;

const KEY = 'cozy-city-journal';

export const DEFAULTS: JournalData = {
  v: 1,
  pets: [],
  met: {},
  stamps: {},
  settings: { interactive: true, strays: true, pets: true, moments: true, stampNotes: true },
  plus: false,
  decor: [],
  sessions: { done: {}, minutes: 0, active: null, focusMode: true },
};

/** Storage that may be missing (private browsing) or full: everything still works, just isn't kept. */
export interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export class Journal {
  data: JournalData;
  private listeners: (() => void)[] = [];

  constructor(private store: Store | null = safeStorage()) {
    this.data = this.load();
  }

  private load(): JournalData {
    try {
      const raw = this.store?.getItem(KEY);
      if (!raw) return structuredClone(DEFAULTS);
      const d = JSON.parse(raw) as Partial<JournalData>;
      return { ...structuredClone(DEFAULTS), ...d, settings: { ...DEFAULTS.settings, ...(d.settings ?? {}) }, sessions: { ...structuredClone(DEFAULTS.sessions), ...(d.sessions ?? {}) } };
    } catch {
      return structuredClone(DEFAULTS);
    }
  }

  save(): void {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* full or unavailable: keep going in memory */
    }
    for (const f of this.listeners) f();
  }

  onChange(f: () => void): void {
    this.listeners.push(f);
  }

  get capacity(): number {
    return this.data.plus ? PLUS_SHELTER : FREE_SHELTER;
  }

  get full(): boolean {
    return this.data.pets.length >= this.capacity;
  }

  has(id: string): boolean {
    return this.data.pets.some((p) => p.id === id);
  }

  adopt(pet: Omit<Pet, 'adopted' | 'around'>, today: string): boolean {
    if (this.has(pet.id) || this.full) return false;
    this.data.pets.push({ ...pet, adopted: today, around: true });
    this.save();
    return true;
  }

  update(id: string, change: Partial<Pick<Pet, 'name' | 'collar' | 'around'>>): void {
    const p = this.data.pets.find((x) => x.id === id);
    if (!p) return;
    Object.assign(p, change);
    this.save();
  }

  /** A stray was seen today. */
  meet(id: string, day: string): void {
    this.data.met[id] = day;
    this.save();
  }

  metOn(id: string): string | undefined {
    return this.data.met[id];
  }

  /** Earn a stamp; true if it's new. */
  stamp(id: string, day: string): boolean {
    if (this.data.stamps[id]) return false;
    this.data.stamps[id] = day;
    this.save();
    return true;
  }

  set<K extends keyof Settings>(k: K, v: Settings[K]): void {
    this.data.settings[k] = v;
    this.save();
  }

  /** Is this part of the interactive layer on? */
  on(k: Exclude<keyof Settings, 'interactive'>): boolean {
    return this.data.settings.interactive && this.data.settings[k];
  }
}

function safeStorage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Local calendar day as YYYY-MM-DD (the viewer's own day: "comes back another day"). */
export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
