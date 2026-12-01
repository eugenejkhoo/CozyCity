/**
 * Places that draw people, read from the map tiles' points of interest.
 * Tiles carry a class and subclass per POI (OpenMapTiles schema) but no
 * opening hours, so each place gets a category with typical hours
 * (see schedule.ts).
 */

export type Category =
  | 'nightlife'
  | 'restaurant'
  | 'foodcourt'
  | 'cafe'
  | 'shop'
  | 'mall'
  | 'office'
  | 'attraction'
  | 'zoo'
  | 'museum'
  | 'park'
  | 'playground'
  | 'school'
  | 'transit'
  | 'worship'
  | 'hotel'
  | 'hospital'
  | 'parking'
  /** A beach: people spread out on the sand. */
  | 'beach'
  /** A square or park corner where people gather to dance or do tai chi (Shanghai). */
  | 'plaza';

export interface Place {
  lng: number;
  lat: number;
  category: Category;
  /** How many people this kind of place draws at its busiest, relative to a café (1). */
  weight: number;
  /** Its name on the map, when it has one. */
  name?: string;
  /** People here face this point (a fireworks show) rather than the place itself. */
  face?: { lng: number; lat: number };
  /** A spot that only fills for an event (watching the fireworks). */
  event?: 'show';
}

/** Relative pull of each category at its busiest. */
export const WEIGHT: Record<Category, number> = {
  nightlife: 5,
  restaurant: 1.2,
  foodcourt: 6,
  cafe: 1,
  shop: 0.4,
  mall: 8,
  office: 1.5,
  attraction: 2.5,
  zoo: 25,
  museum: 3,
  park: 2,
  playground: 2,
  school: 4,
  transit: 2.5,
  worship: 2,
  hotel: 1,
  hospital: 2,
  parking: 0,
  beach: 30,
  plaza: 14,
};

/** Map an OpenMapTiles POI class/subclass to a category; null for street furniture etc. */
export function categorize(cls: string, subclass = ''): Category | null {
  switch (cls) {
    case 'bar':
    case 'beer':
      return 'nightlife';
    case 'restaurant':
      return 'restaurant';
    case 'fast_food':
      return subclass === 'food_court' ? 'foodcourt' : 'restaurant';
    case 'cafe':
    case 'bakery':
    case 'ice_cream':
      return 'cafe';
    case 'shop':
      return subclass === 'mall' || subclass === 'department_store' ? 'mall' : 'shop';
    case 'clothing_store':
    case 'grocery':
    case 'jewelry':
    case 'hairdresser':
      return 'shop';
    case 'office':
    case 'bank':
      return subclass === 'taxi' ? null : 'office';
    case 'attraction':
    case 'castle':
    case 'theme_park':
    case 'aquarium':
    case 'stadium':
    case 'theatre':
    case 'cinema':
    case 'music':
      return 'attraction';
    case 'zoo':
      return 'zoo';
    case 'museum':
      return 'museum';
    case 'art_gallery':
      // Most "art_gallery" POIs are outdoor artworks, which don't draw crowds.
      return subclass === 'artwork' ? null : 'museum';
    case 'park':
    case 'garden':
      return 'park';
    case 'playground':
      return 'playground';
    case 'school':
    case 'college':
    case 'kindergarten':
      return 'school';
    case 'bus':
    case 'railway':
      return 'transit';
    case 'entrance':
      return subclass === 'subway_entrance' ? 'transit' : null;
    case 'place_of_worship':
      return 'worship';
    case 'lodging':
      return 'hotel';
    case 'hospital':
      return subclass === 'clinic' ? null : 'hospital';
    case 'parking':
      return 'parking';
    default:
      return null;
  }
}

export function toPlace(lng: number, lat: number, cls: string, subclass?: string, name?: string): Place | null {
  const category = categorize(cls, subclass);
  if (!category) return null;
  // Nightclubs pull bigger crowds than an ordinary bar.
  const weight = WEIGHT[category] * (subclass === 'nightclub' ? 2 : 1);
  return name ? { lng, lat, category, weight, name } : { lng, lat, category, weight };
}

/** Places drawn outdoors are emptied by rain; indoor ones barely notice. */
export const OUTDOOR: ReadonlySet<Category> = new Set(['park', 'playground', 'zoo', 'attraction', 'beach', 'plaza']);
