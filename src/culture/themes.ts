/**
 * Each city's character: building colours, what's on its roads and rivers,
 * which little props line its streets, and the sounds it adds. Culture comes
 * from places, food, transport, buildings and festivals; the townsfolk stay
 * the same friendly design everywhere.
 */
import type { ThemeId } from '../cities.ts';

type Triple = [day: string, dusk: string, night: string];

export type PropKind =
  | 'hawker' // round tables and stools by hawker centres
  | 'vending' // glowing vending machines along the pavement
  | 'konbini' // convenience stores glowing day and night
  | 'izakaya' // a red paper lantern by restaurant and bar doors
  | 'watertowers' // wooden water tanks on rooftops
  | 'foodcarts' // food carts with umbrellas at corners
  | 'cafetables' // pavement café tables
  | 'beach'; // umbrellas and towels on the sand in summer

export type BoatStyle = 'bumboat' | 'ferry' | 'yakatabune' | 'cruise' | 'water-taxi';

export type Accent = 'koel' | 'crossing' | 'gulls' | 'horns' | 'bell' | 'ferry-horn' | 'crickets' | 'cicadas' | 'hawker';

export interface Theme {
  id: ThemeId;
  buildings: Triple[];
  cars: string[];
  /** Taxis in their city colour, as a share of cars. */
  taxi?: { colour: string; share: number };
  /** Share of road vehicles that are scooters and e-bikes. */
  scooters: number;
  boat: BoatStyle;
  boatColours: { hull: string[]; roof: string[] };
  train: { body: string; stripe: string };
  /** Share of small streets lined with trees, and the usual kind. */
  streetTrees: number;
  tree: 'round' | 'palm' | 'plane';
  props: PropKind[];
  /** Mornings of tai chi and evenings of square dancing in parks. */
  plazas: boolean;
  accents: Accent[];
}

const PASTEL_CARS = ['#ff9aa2', '#ffb7a1', '#ffd88a', '#b5e8a3', '#9ad7e8', '#a9b8ff', '#d4a5f5', '#ffffff'];

export const THEMES: Record<ThemeId, Theme> = {
  // Shophouse pastels: peach, rose, butter, mint, lilac and sky.
  singapore: {
    id: 'singapore',
    buildings: [
      ['#ffc9b9', '#f4b0a0', '#5a4a78'],
      ['#ffb8cc', '#efa2b6', '#5e4778'],
      ['#ffe2a6', '#f3c78f', '#5a5270'],
      ['#bfe8cf', '#e9c2b4', '#46597a'],
      ['#d8c8f5', '#d0b0d8', '#544a86'],
      ['#bfdcfa', '#d9b7d6', '#4a5b8a'],
    ],
    cars: PASTEL_CARS,
    scooters: 0.04,
    boat: 'bumboat',
    boatColours: { hull: ['#f7c873', '#9ad7e8', '#ff9aa2', '#b5e8a3'], roof: ['#ff8f8f', '#7cc6fe', '#ffd166'] },
    train: { body: '#f4f4f8', stripe: '#ff8f8f' },
    streetTrees: 0.35,
    tree: 'round',
    props: ['hawker', 'cafetables'],
    plazas: false,
    accents: ['koel', 'crickets', 'hawker'],
  },
  // Pale concrete and soft wood, with the odd bright sign.
  tokyo: {
    id: 'tokyo',
    buildings: [
      ['#f1ece4', '#e9d4c8', '#4f4d70'],
      ['#e2e6ea', '#d9c9cf', '#474f74'],
      ['#f6d9d2', '#ecbcb4', '#5a4874'],
      ['#d9e8d6', '#d8c6b2', '#465a72'],
      ['#f3e4c4', '#e9c9a2', '#585070'],
      ['#d6def5', '#d2bcd6', '#4a5486'],
    ],
    cars: ['#ffffff', '#f2f2f2', '#dfe6ee', '#ffd8a8', '#cfe8ff', '#b5e8a3', '#ffc2d1'],
    taxi: { colour: '#7fb59a', share: 0.12 },
    scooters: 0.06,
    boat: 'yakatabune',
    boatColours: { hull: ['#c9a27a', '#b8916a'], roof: ['#6f5a4a', '#8a6b55'] },
    train: { body: '#e9ecef', stripe: '#8ed49a' },
    streetTrees: 0.2,
    tree: 'round',
    props: ['vending', 'konbini', 'izakaya'],
    plazas: false,
    accents: ['crossing', 'cicadas', 'crickets'],
  },
  // Sandstone, white weatherboard, terracotta and sea colours.
  sydney: {
    id: 'sydney',
    buildings: [
      ['#f4dcbc', '#ecc19e', '#5c5070'],
      ['#ffffff', '#f2d8cc', '#50557c'],
      ['#f6c3aa', '#eaa892', '#5e4a72'],
      ['#c8ebe2', '#e0c6b6', '#465c7a'],
      ['#bfe0f7', '#d8b9d4', '#485a88'],
      ['#f9e7a9', '#f0c894', '#5a5470'],
    ],
    cars: PASTEL_CARS,
    scooters: 0.03,
    boat: 'ferry',
    boatColours: { hull: ['#7fc99a'], roof: ['#ffe08a'] },
    train: { body: '#eef0f4', stripe: '#ffcf5c' },
    streetTrees: 0.4,
    tree: 'round',
    props: ['cafetables', 'beach'],
    plazas: false,
    accents: ['gulls', 'ferry-horn', 'cicadas'],
  },
  // Brownstone, red brick and cream, softened.
  newyork: {
    id: 'newyork',
    buildings: [
      ['#e8b9a8', '#dc9f91', '#5c4470'],
      ['#dcc0a8', '#d1a58f', '#55486c'],
      ['#f3e6cf', '#e8c8b0', '#525273'],
      ['#c9d3e6', '#cdb8cf', '#475280'],
      ['#cfe0cf', '#d6c0aa', '#4a5a74'],
      ['#f6d7a0', '#ebbd8a', '#5a5070'],
    ],
    cars: ['#ffffff', '#dfe6ee', '#c9d3e6', '#ff9aa2', '#b5e8a3', '#a9b8ff', '#e6e1d8'],
    taxi: { colour: '#ffd23f', share: 0.3 },
    scooters: 0.02,
    boat: 'water-taxi',
    boatColours: { hull: ['#ffffff'], roof: ['#7cc6fe', '#ffd23f'] },
    train: { body: '#d9dde3', stripe: '#a9b8ff' },
    streetTrees: 0.5,
    tree: 'round',
    props: ['watertowers', 'foodcarts', 'cafetables'],
    plazas: false,
    accents: ['horns', 'crickets'],
  },
  // Shikumen grey brick with red trim, cream and jade.
  shanghai: {
    id: 'shanghai',
    buildings: [
      ['#dedad3', '#d6c3b8', '#4e4c6e'],
      ['#f2b8ae', '#e69f97', '#5c4570'],
      ['#f4e8d4', '#e9cdb4', '#55526e'],
      ['#c4e3d4', '#d4c4b0', '#46596f'],
      ['#e8d0b0', '#dfb595', '#574c6c'],
      ['#cfd8ef', '#cdbad3', '#4a5284'],
    ],
    cars: ['#ffffff', '#f2f2f2', '#dfe6ee', '#9ad7e8', '#ffd8a8', '#b5e8a3', '#d4a5f5'],
    taxi: { colour: '#6fcfc3', share: 0.1 },
    scooters: 0.22,
    boat: 'cruise',
    boatColours: { hull: ['#ffffff', '#f6e7c8'], roof: ['#ff8f8f', '#ffd166'] },
    train: { body: '#eef0f4', stripe: '#7cc6fe' },
    streetTrees: 0.65,
    tree: 'plane',
    props: ['cafetables'],
    plazas: true,
    accents: ['bell', 'ferry-horn', 'cicadas'],
  },
};
