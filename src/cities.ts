export interface City {
  id: string;
  name: string;
  /** The neighbourhood the camera opens on. */
  area: string;
  lng: number;
  lat: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

/** Walkable, characterful neighbourhoods, framed close enough to see people. */
export const CITIES: City[] = [
  { id: 'singapore', name: 'Singapore', area: 'Tanjong Pagar', lng: 103.8439, lat: 1.2795, zoom: 17, pitch: 50, bearing: -20 },
  { id: 'clarke-quay', name: 'Clarke Quay', area: 'Singapore River', lng: 103.8465, lat: 1.2899, zoom: 17, pitch: 50, bearing: 20 },
  { id: 'singapore-zoo', name: 'Singapore Zoo', area: 'Mandai', lng: 103.7930, lat: 1.4043, zoom: 16.6, pitch: 50, bearing: 0 },
  { id: 'tokyo', name: 'Tokyo', area: 'Shibuya', lng: 139.7006, lat: 35.6595, zoom: 17, pitch: 50, bearing: 30 },
  { id: 'kyoto', name: 'Kyoto', area: 'Gion', lng: 135.7765, lat: 35.0036, zoom: 17, pitch: 50, bearing: 0 },
  { id: 'paris', name: 'Paris', area: 'Le Marais', lng: 2.3601, lat: 48.8573, zoom: 17, pitch: 50, bearing: -15 },
  { id: 'london', name: 'London', area: 'Soho', lng: -0.1337, lat: 51.5133, zoom: 17, pitch: 50, bearing: 10 },
  { id: 'new-york', name: 'New York', area: 'West Village', lng: -74.0037, lat: 40.7343, zoom: 17, pitch: 50, bearing: 29 },
  { id: 'amsterdam', name: 'Amsterdam', area: 'Jordaan', lng: 4.8829, lat: 52.3747, zoom: 17, pitch: 50, bearing: 0 },
  { id: 'san-francisco', name: 'San Francisco', area: 'Mission', lng: -122.4202, lat: 37.7599, zoom: 17, pitch: 50, bearing: 0 },
];
