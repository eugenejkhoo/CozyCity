# Cozy City

A cozy, toy-town version of real cities to keep open while you work. Little
pastel cars drive the real streets, chubby townsfolk fill the places that are
busy right now, the light follows the real sun, the weather follows the real
sky, and a generated soundscape (rain, city hum, café murmur, lo-fi) plays
softly.

Everyone you see is simulated. Nothing is tracked or recorded.

**Live: https://eugenejkhoo.github.io/CozyCity/**

## Run it

Requires Node 22.13 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173 and choose **Enter with sound** or **Enter quietly**.

Production build (a static site: host the `dist/` folder anywhere):

```bash
npm run build
```

Tests:

```bash
npm test
```

## Publish it (GitHub Pages)

`.github/workflows/pages.yml` tests, builds and publishes the site on every
push to `main`. One-time setup in the GitHub repository: **Settings → Pages →
Build and deployment → Source: GitHub Actions**. The site appears at
`https://<user>.github.io/<repo>/` (the workflow sets the base path from the
repository's name).

## Using it

| Control | What it does |
|---|---|
| Drag, scroll, right-drag | Move, zoom, tilt and turn the map |
| **Places** | Fly to a cozy neighbourhood: Singapore, Clarke Quay, Singapore Zoo, Tokyo, Kyoto, Paris, London, New York, Amsterdam, San Francisco. Or go anywhere: every street has traffic. |
| **Weather** | Live (from the real sky) or choose clear, rain or snow |
| **Time** | Live (local time where you're looking), quick picks (morning, noon, sunset, night) or a slider for any time of day. Light, crowds and traffic all follow it. |
| **Sound** | Turn sound on or off and mix rain, city, café and lo-fi |
| **Drift** | The camera slowly turns, like a diorama on a turntable |
| **Focus** (or press F) | Hide every control. Move the mouse to get them back; Esc also works. |

Zoom to street level (about zoom 15.6) to see people, benches and birds.
Further out, busy places show as soft coloured glows (pink for nightlife,
orange for food, green for parks and the zoo). Below about zoom 12.5 the city
is a quiet overview.

Try **Singapore Zoo** at 11:00 and then at 23:00, or **Clarke Quay** at noon
and then at 23:00: the zoo empties at closing time and the crowds move to the
bars along the river (busier still on Friday and Saturday nights).

## What's in the little world

- **Townsfolk**: original characters (a chubby rounded body, a big round head,
  stubby arms and a tiny sprout), in pastel colours, softly glowing after dark.
  They walk with a bob, chat in small groups, sit on benches in parks and
  cafés, peek into shop windows and dance outside clubs. Umbrellas come out
  when it rains.
- **Realistic crowds**: people walk footpaths, pedestrian streets and the
  pavements of small roads. They cross main roads only at junctions, never walk
  along them or on motorways, never walk through buildings, and keep to the
  kerb where shophouses are built up to the street. Each place in the map
  (bars, restaurants, food courts, cafés, shops, malls, offices, the zoo,
  museums, parks, playgrounds, schools, stations…) draws people by its typical
  hours for the local time and day of the week. Offices fill on weekday
  mornings, the zoo is busy by day and closed at night, bars and clubs fill
  after dark and run late on Friday and Saturday, and rain empties parks but not
  malls. Office workers and commuters disappear indoors instead of standing
  outside.
- **Traffic** follows a daily rhythm (rush hours busy, small hours quiet), with
  more of it on the roads near busy places. Car parks fill with parked cars when
  places nearby are busy.
- **Night**: streetlights with pools of warm light, lit windows in the
  buildings, headlights and tail lights, lanterns on boats.
- **Birds** peck and hop in parks and on grass, and now and then a flock lifts
  off and circles. They go to roost at dusk.
- **Boats** drift along rivers and canals.

## How it works

- `src/map.ts`: OpenFreeMap's light style, recoloured into pastels that blend
  day → dusk → night (`src/palette.ts`), with toy-scale 3D buildings in six
  pastel colours and generated window patterns at night.
- `src/scene/`: a three.js scene drawn inside MapLibre as a custom 3D layer, so
  it shares the depth buffer with the buildings and they hide whatever is
  behind them. Every kind of object is one instanced mesh with soft cel shading
  (`models.ts` builds the toys from simple shapes; no downloaded assets).
- `src/sim.ts`: a road graph from the real road lines in the loaded map tiles.
  Cars keep to the correct side of the road for the country, queue behind each
  other and pick a new turn at each junction.
- `src/life/`: places from the map's points of interest (`places.ts`), typical
  hours per kind of place (`schedule.ts`), walking rules, pavements and A*
  routing (`path.ts`), the crowd (`crowd.ts`), and birds, boats, streetlights,
  parked cars and the activity glows (`ambient.ts`).
- `src/world.ts`: reads the map in view and runs everything each frame.
- `src/sky.ts`: the sun's altitude for any place and time.
- `src/weather.ts`: live weather from Open-Meteo, mapped to a mood and intensity.
- `src/audio.ts`: every sound is synthesised with Web Audio (no recordings, no
  licensing). Rain follows the weather; the city and café quieten at night.
  Sound keeps playing when the tab is in the background; drawing pauses.

## Data and licences

- Map: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org),
  data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Weather: [Open-Meteo](https://open-meteo.com). Its free API is for
  non-commercial use. A paid product needs their commercial plan, or another
  weather source behind a small server.
- 3D: [three.js](https://threejs.org) (MIT).

## Known limits and next steps

- Opening hours are typical hours by kind of place, not each place's real
  hours (map tiles don't carry them). OpenStreetMap's `opening_hours` could be
  added for places that have them, through a small server or a prepared file.
- Lit windows are a pattern on every building at night, including ones that
  are closed (offices, the zoo's buildings).
- Figures are drawn larger than life so they can be seen, so in very narrow
  lanes they can brush against walls.
- Ideas: a desktop wallpaper version, seasonal touches (lanterns, snowmen),
  more kinds of townsfolk and pets, real-time transit vehicles where open data
  exists.
