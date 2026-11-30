# Cozy City

Little dioramas of real neighbourhoods to keep open while you work. Pastel
cars drive the real streets, chubby townsfolk fill the places that are busy
right now, festivals and seasons follow the real calendar, the light follows
the real sun, the weather follows the real sky, and a generated soundscape
follows whatever you're looking at.

Everyone you see is simulated. Nothing is tracked or recorded.

**Live: https://eugenejkhoo.github.io/CozyCity/**

## The neighbourhoods

Each one is a bounded diorama about 1.3 km across: you can zoom, tilt and look
around, but not wander off, and the world beyond its edge fades into a soft
tabletop.

| City | Neighbourhoods | Look out for |
|---|---|---|
| Singapore | Chinatown, Clarke Quay, Little India, Singapore Zoo | Rainbow shophouse rows, a toy Buddha Tooth Relic Temple, lantern lanes, hawker centre tables, the Sri Veeramakaliamman temple tower, bumboats with painted eyes, Deepavali lights, elephants and giraffes at the zoo, a koel at dawn |
| Tokyo | Shibuya, Asakusa, Ueno | Sensō-ji's hall, pagoda and Kaminarimon gate, the lantern lane of Nakamise, neon and screens in Shibuya, vending machines, glowing konbini, trains on the real lines, pandas, cherry blossom in spring, autumn leaves, winter illuminations |
| Sydney | Circular Quay, Bondi Beach, Newtown | The harbour bridge's arch, green-and-yellow ferries, beach umbrellas and towels in summer, palms, jacarandas in late spring, gulls |
| New York | West Village, Times Square, DUMBO | Times Square's signs and screens, the bridges over the East River, rooftop water towers, yellow cabs, food carts, bare trees and Christmas lights in winter |
| Shanghai | The Bund, Yu Garden, Former French Concession | The Pudong skyline across the Huangpu, the Huxinting teahouse, cruise boats, red lanterns, plane-tree avenues turning gold, tai chi at dawn and square dancing after dinner, lots of e-bikes |

Culture comes from places, food, transport, buildings and festivals; the
townsfolk are the same friendly design everywhere.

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
push to `main`. The site appears at `https://<user>.github.io/<repo>/` (the
workflow sets the base path from the repository's name).

## Using it

| Control | What it does |
|---|---|
| Drag, scroll, right-drag | Look around, zoom, tilt and turn |
| **Places** | Pick a city and neighbourhood |
| **Weather** | Live (from the real sky) or choose clear, rain or snow |
| **Time** | Live (the local time there), quick picks, or a slider for any time of day; pick a day of the week; **Watch a day** plays 24 hours in a minute |
| **Sound** | Turn sound on or off and mix rain, city, people, nature and lo-fi |
| **Drift** | The camera slowly turns, like a diorama on a turntable |
| **Focus** (or press F) | Hide every control. Move the mouse to get them back; Esc also works. |

The address bar is always a link to what you're looking at, for example
`#tokyo/ueno?t=21.5&d=5` (Ueno at 9:30 pm on a Friday). Zoom right in to see
the townsfolk's faces.

Try **Singapore Zoo** at 11:00 and then at 23:00, or **Clarke Quay** at noon
and then on Friday at 23:00: the zoo empties at closing time and the crowds move
to the bars along the river. Or **Watch a day** in Shanghai's French
Concession for the tai chi at dawn and dancing after dinner.

## What's in the little world

- **Townsfolk**: original characters (a chubby rounded body, a big round head
  with dot eyes and rosy cheeks, stubby arms and a tiny sprout), softly glowing
  after dark. They walk with a bob, come in pairs (friends, or a parent with a
  child), chat face to face, sit on benches, peek into shop windows, dance
  outside clubs and in plazas, do tai chi, and walk their dogs. Children at the
  zoo and playgrounds sometimes carry balloons; umbrellas come out in the rain.
- **Realistic crowds**: people walk footpaths and pavements (on the pavement
  side of the street, clear of shopfronts), cross trunk roads only at
  junctions, never walk along motorways, and never through buildings. Each
  place on the map draws people by its typical hours for the local time and
  day of the week: offices fill on weekday mornings, the zoo is busy by day and
  shut at night, bars fill after dark and run late on Friday and Saturday,
  beaches fill on summer afternoons, and rain empties parks but not malls.
- **Traffic** follows a daily rhythm, with more of it near busy places, each
  city's taxis and (in Shanghai especially) e-bikes. Car parks fill when places
  nearby are busy. Trains run on the real surface railways.
- **Night**: streetlights with pools of warm light, and lit windows that follow
  what each building is (homes glow in the evening, offices go dark late, the
  zoo and museums are dark after closing).
- **Seasons and festivals by the real date**: cherry blossom, autumn leaves,
  bare winter trees and jacarandas; lanterns for Lunar New Year and the
  Mid-Autumn Festival, Deepavali lights, Christmas trees in lights, Tokyo's
  winter illuminations.
- **Landmarks**: stylised toy versions of each neighbourhood's signature
  buildings, placed on their real footprints; bridges built from the map (towers
  and cables, or an arch in Sydney); a distant skyline from the Bund; toy
  animals at the zoos; neon signs and changing screens in Shibuya and Times
  Square.
- **Birds** peck in parks and fly off in flocks; **boats** cross rivers and
  harbours in each city's style.
- **Sound** follows what's on screen: traffic, a murmur where people are, wok
  clatter by hawker centres, muffled music near the bars at night, birds and
  rustling leaves in parks, crickets and cicadas in season, water by the river,
  waves at the beach, and a few accents per city.

## How it works

- `src/cities.ts`: the cities and their neighbourhoods.
- `src/area/`: fetches a neighbourhood's vector tiles once (`tiles.ts`, clipped
  so tiles join exactly) and turns them into roads, rail, places, buildings,
  parks, water and sand (`data.ts`).
- `src/world.ts`: builds the neighbourhood once and runs it every frame; only
  what's on screen is drawn, and nothing is rebuilt while you look around.
- `src/culture/`: each city's theme (`themes.ts`), seasons and festival dates
  (`calendar.ts`), props placed from the real map (`props.ts`), and landmarks,
  bridges and zoo animals (`landmarks.ts`).
- `src/life/`: places and typical hours (`places.ts`, `schedule.ts`), walking
  and routing (`path.ts`), the crowd (`crowd.ts`), lit windows (`windows.ts`),
  trains (`trains.ts`), and birds, boats, streetlights and parked cars
  (`ambient.ts`).
- `src/map.ts`: OpenFreeMap's light style recoloured into pastels that blend
  day → dusk → night, the diorama's soft edge, and the buildings.
- `src/scene/`: a three.js scene drawn inside MapLibre as a custom 3D layer, so
  buildings hide whatever is behind them. Toys and landmarks are built from
  simple shapes (`models.ts`, `landmarks.ts`); no downloaded assets.
- `src/audio.ts`: every sound is synthesised with Web Audio (no recordings, no
  licensing).
- `src/sky.ts`, `src/weather.ts`: the sun, and live weather from Open-Meteo.

## Data and licences

- Map: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org),
  data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Weather: [Open-Meteo](https://open-meteo.com). Its free API is for
  non-commercial use. A paid product needs their commercial plan, or another
  weather source behind a small server.
- 3D: [three.js](https://threejs.org) (MIT).

## Known limits and next steps

- Opening hours are typical hours by kind of place, not each venue's real hours.
- Shanghai's map data is thinner than the other cities', so its neighbourhoods
  have fewer places (and so fewer people at them).
- Festival dates are listed for 2026–2028; Deepavali after 2027 is added when
  Singapore announces it.
- Figures are drawn larger than life so they can be seen, so in very narrow
  lanes they can brush against walls.
- Landmarks are simple stylised toys, not models of the real buildings. Some
  landmarks' images are protected for commercial use (the Sydney Opera House
  is deliberately left out); check before selling merchandise or ads that
  feature them.
- Ideas: a desktop wallpaper version, more cities, New Year's Eve fireworks,
  real-time transit where open data exists.
