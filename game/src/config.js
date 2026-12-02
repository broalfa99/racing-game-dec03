// Sunset Ridge Rush — configuration: track shape, cars, race rules.
// All art is drawn in code; no external assets, no network requests.
export const GAME_TITLE = 'SUNSET RIDGE RUSH';
export const TRACK_NAME = 'Ridge Circuit';
export const TOTAL_LAPS = 3;
export const VIEW_W = 1280;
export const VIEW_H = 720;

// Track control points (world units). The loop is sampled with Catmull-Rom
// into a dense centreline; the road is drawn around it.
export const TRACK_POINTS = [
  [420, 320], [880, 230], [1420, 260], [1880, 420], [2030, 780],
  [1860, 1140], [1420, 1300], [920, 1260], [520, 1120], [300, 760],
  [330, 470],
];
export const ROAD_HALF = 58;          // half width of the asphalt
export const SAMPLES_PER_SEGMENT = 48;

// Car physics (world units are roughly pixels; 1 unit ~ 1 m on screen).
export const PLAYER_ACCEL = 460;
export const PLAYER_BRAKE = 720;
export const PLAYER_REVERSE = 180;
export const TOP_SPEED = 540;         // ~270 km/h on the HUD
export const STEER_RATE = 2.1;        // rad/s at low speed
export const GRIP = 3.4;              // how fast velocity aligns with heading
export const OFFTRACK_DRAG = 2.4;     // extra drag multiplier on grass
export const KMH_PER_UNIT = 0.5;      // speed units -> displayed km/h

// The four cars on the grid. The player is index 0.
export const CARS = [
  { name: 'YOU',     color: '#ffcf3d', dark: '#c89a12', number: 7,  skill: 1.0,  player: true },
  { name: 'KAI',     color: '#e5484d', dark: '#a92e32', number: 12, skill: 0.94 },
  { name: 'MIRA',    color: '#3d9bff', dark: '#1f66b8', number: 23, skill: 0.90 },
  { name: 'DARIO',   color: '#7ee081', dark: '#3f8f43', number: 41, skill: 0.86 },
];

export const COUNTDOWN_MS = 3000;
