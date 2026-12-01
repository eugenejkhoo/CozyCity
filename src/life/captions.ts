/**
 * A few words on what someone is up to, for the chip shown while you follow
 * them: "Heading to Maxwell Food Centre", "Having lunch at …", "Out for a
 * stroll", "Heading home".
 */
import type { Category, Place } from './places.ts';

/** Just what a caption needs to know about a person. */
export interface Doing {
  /** Walking somewhere (not yet at their spot). */
  walking: boolean;
  leaving: boolean;
  /** Index into places, or -1 for a stroller. */
  goal: number;
  pose: string;
  dog: boolean;
  balloon: boolean;
  kid: boolean;
  /** With a friend or family. */
  together: boolean;
}

const KIND: Record<Category, string> = {
  nightlife: 'a bar',
  restaurant: 'a restaurant',
  foodcourt: 'the food centre',
  cafe: 'a café',
  shop: 'a shop',
  mall: 'the mall',
  office: 'the office',
  attraction: 'the sights',
  zoo: 'the zoo',
  museum: 'the museum',
  park: 'the park',
  playground: 'the playground',
  school: 'school',
  transit: 'the station',
  worship: 'the temple',
  hotel: 'the hotel',
  hospital: 'the clinic',
  parking: 'the car park',
  beach: 'the beach',
  plaza: 'the square',
};

/** A meal by the clock. */
export function meal(hour: number): string {
  if (hour < 10.5) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 17.5) return 'a snack';
  if (hour < 22) return 'dinner';
  return 'a late bite';
}

/** "Maxwell Food Centre", or "一蘭 (a restaurant)" when the name isn't in Latin letters, or just "a restaurant". */
export function placeLabel(place: Place): string {
  const kind = KIND[place.category];
  if (!place.name) return kind;
  if (/[A-Za-z]/.test(place.name)) return place.name;
  return `${place.name} (${kind.replace(/^the /, 'a ')})`;
}

export function caption(d: Doing, places: readonly Place[], hour: number): string {
  const place = d.goal >= 0 ? places[d.goal] : null;
  const withWho = d.together ? (d.kid ? ' with family' : ' with a friend') : '';
  if (d.leaving) return `Heading home${withWho}`;
  if (!place) {
    if (d.dog) return 'Walking the dog';
    if (d.balloon) return `Out for a stroll with a balloon`;
    return `Out for a stroll${withWho}`;
  }
  const at = placeLabel(place);
  if (d.walking) return `Heading to ${at}${withWho}`;
  switch (place.category) {
    case 'foodcourt':
    case 'restaurant':
      return `Having ${meal(hour)} at ${at}`;
    case 'cafe':
      return hour < 17 ? `Having a coffee at ${at}` : `Unwinding at ${at}`;
    case 'nightlife':
      return d.pose === 'dance' ? `Dancing at ${at}` : `Out for drinks at ${at}`;
    case 'plaza':
      return d.pose === 'taichi' ? 'Doing tai chi in the square' : d.pose === 'dance' ? 'Dancing in the square' : 'Watching the dancers';
    case 'shop':
    case 'mall':
      return `Browsing at ${at}`;
    case 'park':
      return `Relaxing in ${at}`;
    case 'playground':
      return 'Playing at the playground';
    case 'zoo':
      return 'Visiting the animals';
    case 'attraction':
    case 'museum':
      return `Sightseeing at ${at}`;
    case 'beach':
      return 'Soaking up the sun on the sand';
    case 'office':
      return `At work at ${at}`;
    case 'school':
      return 'At school';
    case 'transit':
      return `Waiting for a train at ${at}`;
    case 'worship':
      return `Visiting ${at}`;
    case 'hotel':
      return `Staying at ${at}`;
    default:
      return `At ${at}`;
  }
}
