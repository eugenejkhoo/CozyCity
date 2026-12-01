/**
 * A little drawn portrait of a pet (inline SVG), in the pattern's colours:
 * for the adopt card and the shelter. Cats have pointed ears and whiskers,
 * dogs floppy ears and a big nose. Strays look a little dusty.
 */
import type { Pattern, PetKind } from '../culture/strays.ts';
import { mix } from '../palette.ts';

const DUST = '#a39488';

export function portrait(kind: PetKind, pattern: Pattern, opts: { collar?: string | null; stray?: boolean; size?: number } = {}): string {
  const size = opts.size ?? 96;
  const tint = (c: string) => (opts.stray ? mix(c, DUST, 0.18) : c);
  const base = tint(pattern.base);
  const patch = tint(pattern.patch);
  const points = tint(pattern.points);
  const bib = tint(pattern.bib);
  const eye = '#2a2238';
  const collar = opts.collar
    ? `<path d="M24 86 Q50 98 76 86" stroke="${opts.collar}" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="50" cy="93" r="4.5" fill="#f2c14e"/>`
    : '';
  const face = `
    <ellipse cx="50" cy="68" rx="${kind === 'cat' ? 14 : 16}" ry="${kind === 'cat' ? 10 : 12}" fill="${bib}"/>
    <circle cx="39" cy="55" r="3.6" fill="${eye}"/><circle cx="61" cy="55" r="3.6" fill="${eye}"/>
    <circle cx="40.2" cy="53.8" r="1.1" fill="#fff"/><circle cx="62.2" cy="53.8" r="1.1" fill="#fff"/>
    <ellipse cx="31" cy="64" rx="5" ry="3" fill="#ff9fb2" opacity="0.55"/><ellipse cx="69" cy="64" rx="5" ry="3" fill="#ff9fb2" opacity="0.55"/>`;
  const art =
    kind === 'cat'
      ? `
    <path d="M24 46 L27 16 L46 32 Z" fill="${points}"/><path d="M76 46 L73 16 L54 32 Z" fill="${points}"/>
    <path d="M28.5 38 L29.5 22 L40 31 Z" fill="#f6b7c3"/><path d="M71.5 38 L70.5 22 L60 31 Z" fill="#f6b7c3"/>
    <ellipse cx="50" cy="56" rx="31" ry="28" fill="${base}"/>
    <ellipse cx="36" cy="44" rx="13" ry="10" fill="${patch}"/>
    ${face}
    <path d="M47 62.5 L53 62.5 L50 66 Z" fill="#f08aa0"/>
    <path d="M44.5 69 Q47.5 72 50 69 Q52.5 72 55.5 69" stroke="${eye}" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <g stroke="${eye}" stroke-width="1" opacity="0.35" stroke-linecap="round"><path d="M30 66 L16 63"/><path d="M30 69 L17 71"/><path d="M70 66 L84 63"/><path d="M70 69 L83 71"/></g>`
      : `
    <ellipse cx="50" cy="56" rx="30" ry="28" fill="${base}"/>
    <ellipse cx="22" cy="52" rx="9" ry="19" transform="rotate(18 22 52)" fill="${points}"/>
    <ellipse cx="78" cy="52" rx="9" ry="19" transform="rotate(-18 78 52)" fill="${points}"/>
    <ellipse cx="62" cy="47" rx="11" ry="10" fill="${patch}"/>
    ${face}
    <ellipse cx="50" cy="63" rx="5.5" ry="4" fill="${eye}"/>
    <path d="M45 71 Q50 75 55 71" stroke="${eye}" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <ellipse cx="50" cy="76" rx="3.5" ry="4" fill="#ff8fa3"/>`;
  return `<svg class="portrait" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">${art}${collar}</svg>`;
}

/** A townsperson: a round head and chubby body in their colour, dot eyes, rosy cheeks and a tiny sprout. */
export function personPortrait(colour: string, kid: boolean, size = 88): string {
  const s = kid ? 0.82 : 1;
  return `<svg class="portrait" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">
    <g transform="translate(50 ${kid ? 58 : 54}) scale(${s}) translate(-50 -54)">
      <ellipse cx="50" cy="86" rx="22" ry="18" fill="${colour}"/>
      <ellipse cx="50" cy="86" rx="22" ry="18" fill="#000" opacity="0.06"/>
      <circle cx="50" cy="48" r="28" fill="${colour}"/>
      <ellipse cx="53" cy="17" rx="4" ry="7" fill="#bde8b8"/>
      <circle cx="40" cy="50" r="3.6" fill="#2a2238"/><circle cx="60" cy="50" r="3.6" fill="#2a2238"/>
      <circle cx="41.2" cy="48.8" r="1.1" fill="#fff"/><circle cx="61.2" cy="48.8" r="1.1" fill="#fff"/>
      <ellipse cx="32" cy="59" rx="5" ry="3" fill="#ff9fb2" opacity="0.7"/><ellipse cx="68" cy="59" rx="5" ry="3" fill="#ff9fb2" opacity="0.7"/>
      <path d="M46 60 Q50 63 54 60" stroke="#2a2238" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    </g></svg>`;
}
