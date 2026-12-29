/** Shared data types for scenarios and the simulation. World units are metres. */

export type Weapon = 'spear' | 'sword' | 'axe' | 'bow' | 'crossbow' | 'sling' | 'javelin' | 'lance' | 'rifle' | 'cannon' | 'sabre' | 'siege' | 'none';

/** A breakable fortification drawn as a line (sim/works.ts). */
export type WorkKind = 'wall' | 'palisade' | 'gate';
export interface WorkDef {
  kind: WorkKind; x1: number; y1: number; x2: number; y2: number;
  /** Side that holds it: that side's stone throwers never aim at it or damage it. */
  side?: number;
  /** Hit points of each piece, if stronger or weaker than usual for its kind. */
  hp?: number;
  /** What the captions call it, e.g. 'outer wall'. */
  name?: string;
}
/** Houses and landmarks: solid, drawn from public/art/works/<kind>.svg. */
export const BUILDINGS = ['house', 'dome-house', 'hut', 'church', 'mosque', 'dome-of-the-rock', 'citadel', 'landing-craft'] as const;
export interface BuildingDef { kind: (typeof BUILDINGS)[number]; /** Centre. */ x: number; y: number; w: number; h: number; /** Radians. */ rot?: number }
export type Shield = 'none' | 'round' | 'large-round' | 'wicker' | 'kite' | 'heater';
export type Mount = 'none' | 'horse' | 'armoured-horse' | 'camel' | 'elephant';

export interface UnitType {
  id: string;
  name: string;
  weapon: Weapon;
  shield: Shield;
  mount: Mount;
  /** Collision radius in metres. */
  radius: number;
  /** Relative mass for pushing. */
  mass: number;
  hp: number;
  /** Damage reduction 0..1 against melee and missiles. */
  armour: number;
  /** Extra reduction when hit from the front (shields). */
  shieldBlock: number;
  meleeDamage: number;
  meleeReach: number;
  /** Seconds between melee attacks. */
  meleeCooldown: number;
  /** Multiplier for damage dealt on impact when moving fast. */
  chargeBonus: number;
  /** Max speed in m/s on flat ground. */
  speed: number;
  /** Ranged attack, if any. */
  ranged?: {
    range: number;
    damage: number;
    cooldown: number;
    /** Spread in metres at max range. */
    spread: number;
    ammo: number;
    /** Splash radius in metres: the round bursts where it lands (artillery shells). */
    blast?: number;
  };
  /** 0..1, how well the unit holds when taking losses. */
  discipline: number;
  /** Aircraft: fly over terrain and troops; nothing on the ground can hit or target them. */
  flies?: boolean;
  /** The gun turns separately from the hull (art: <id>.svg hull and <id>-turret.svg, pivot at the centre). */
  turret?: boolean;
  /** A fixed-wing aircraft (with flies): never stops, turns in wide circles and attacks in strafing or bombing runs. */
  jet?: 'gun' | 'bombs';
  /** On 'advance', halts at firing range like riflemen instead of closing in (tanks, IFVs, aircraft). */
  standoff?: boolean;
  /** Wears a gas mask or respirator: unharmed by Scenario.gas. */
  gasMask?: boolean;
  /** A crewed weapon like a machine gun: one circle is one gun, never re-divided by the men-per-circle setting. */
  crewServed?: boolean;
  /** A structure or emplacement: never moves, is never pushed, routed or re-formed. */
  static?: boolean;
  /** Share of damage it takes from [small arms and arrows, melee]. Cannon, shells, bombs and boulders do full damage. */
  fortified?: [number, number];
  /** Embrasure: fires only this far (radians) either side of the way it was placed. */
  arc?: number;
  /** Drawn this many metres across instead of 6, and never turned to aim (a warship lying off a beach). */
  art?: number;
  /** Cannot shoot closer than this (metres). */
  minRange?: number;
  /** Siege machines: throws boulders or bolts, batters walls, or bridges them. */
  siege?: 'boulder' | 'bolt' | 'ram' | 'tower';
  /** A warship: one circle is one ship with its crew (sim/naval.ts). `hp` is the strength of the hull. */
  ship?: {
    /** Hull size in metres, and the size of the square its art covers. */
    length: number; beam: number; art: number;
    /** Rowing and ramming speed (m/s) and turning rate (rad/s). */
    cruise: number; sprint: number; turn: number;
    /** Damage of her ram (multiplier), and the chance she backs off after striking instead of staying locked. */
    ramPower: number; backs: number;
    /** Fighting men on deck, how good they are, and arrows per volley. */
    marines: number; fight: number; volley: number;
    /** High-sided: suffers in a swell. */
    tall?: boolean;
  };
  /** Heavy units can break thin ice (see scenario.iceStrength). */
  weight: number;
}

/**
 * hold: stand until enemies come close, then attack. defend: keep the position
 * (go to the waypoint first) and only the front rank fights. advance / charge: close with the nearest
 * enemy (charge at a run). skirmish: shoot from range, fall back from melee.
 * withdraw: march to the waypoint without stopping to fight.
 * surrender: lay down arms and walk to the waypoint; nobody attacks them.
 * shoot: stand and shoot at the given target regiment (or nearest).
 */
export type Order = 'hold' | 'defend' | 'advance' | 'charge' | 'skirmish' | 'withdraw' | 'surrender' | 'shoot';

/**
 * line: ranks and files (the default).
 * phalanx: close-packed deep hoplite block; harder to break from the front, slower.
 * shieldwall: shields locked in a tight line; best frontal defence, slow, holds its ground.
 * column: narrow marching column; regiments switch to it automatically on long marches.
 * orb: all-round defence in rings facing outwards; disciplined troops form it when surrounded.
 * crescent: line with the wings thrown forward to wrap round the enemy.
 * wedge: point forward (the crusader "boar's head").
 * loose: open order for skirmishers.
 */
export type Formation = 'line' | 'phalanx' | 'shieldwall' | 'column' | 'orb' | 'crescent' | 'wedge' | 'loose';

export interface OrderChange {
  /** Seconds from the start. */
  at: number;
  order: Order;
  waypoint?: { x: number; y: number };
  /** Name of a regiment to go for (advance/charge/shoot). */
  target?: string;
  /** Leave the field once the waypoint is reached. */
  leave?: boolean;
  /** Travel speed in m/s while carrying out this order, overriding the unit's own (e.g. moving by railway). */
  speed?: number;
  /** The regiment breaks and flees on the spot (towards this order's waypoint if it has `leave`). */
  panic?: boolean;
  /** From now on they strike less hard and shoot less often (0..1): hemmed in shoulder to shoulder, pinned down, or worn out. */
  vigour?: number;
}

/** Poison gas released along the line (x1,y1)-(x2,y2) and carried by the wind (see sim/gas.ts). */
export interface GasCloud {
  /** Seconds from the start. */
  at: number;
  x1: number; y1: number; x2: number; y2: number;
  /** Wind velocity in m/s of battle time. */
  wx: number; wy: number;
  /** Front-to-back depth of the cloud, and how far downwind it drifts before it is gone (metres). */
  depth: number; reach: number;
  /** Hit points lost per second by an unprotected man in the thickest gas (varies from man to man). */
  damage: number;
}

export interface ScenarioEvent {
  at: number;
  text: string;
  /** Optional sound cue. */
  sound?: 'horn' | 'cry' | 'trumpet';
  /** How sure we are. Left out: agreed history. 'source': told by an ancient or later writer. 'legend': a story that historians doubt or reject. */
  kind?: 'source' | 'legend';
}

/** What really happened, shown when the battle ends beside what happened in the game. */
export interface Aftermath {
  /** Real losses of side 0 and side 1. */
  losses: [string, string];
  /** What followed. */
  after: string[];
  /** Where this version differs from history. */
  differs: string[];
  sources?: string;
}

export interface RegimentDef {
  name: string;
  /** The name before translation (see i18n.ts). */
  key?: string;
  faction: string;
  unitType: string;
  /** Number of circles in this regiment. */
  count: number;
  /** Centre of the formation in world metres. */
  x: number;
  y: number;
  /** Facing angle in radians (0 = +x, π/2 = +y). */
  facing: number;
  /** Number of files (ranks are derived from count). */
  width: number;
  /** Gap between circles. */
  spacing?: number;
  order: Order;
  /** Seconds after the start before the order is carried out. */
  delay?: number;
  /** Optional waypoint the regiment marches to before engaging. */
  waypoint?: { x: number; y: number };
  /** Men represented by one circle; shown in the HUD. */
  menPerUnit?: number;
  formation?: Formation;
  /** Try to hit the enemy in the flank or rear when he is busy with someone else
   *  (cavalry always does; set true for infantry). */
  flank?: boolean;
  /** Later order changes, in time order. */
  orders?: OrderChange[];
  /** Name of a regiment to march with (keeps the offset until fighting starts). */
  follow?: string;
  /** Offset from the leader's centre in the leader's frame: x forward, y to the right. */
  followOffset?: { x: number; y: number };
  /** A named commander (e.g. Leonidas) marches with this regiment. Looked up by
   *  name in Scenario.commanders for title and bio; an unlisted name still shows. */
  commander?: string;
  /** The commander died in this battle in history, so the simulation may kill him.
   *  Without it he is only ever wounded. */
  commanderFalls?: boolean;
  /** When he died, in battle seconds: he is only wounded before this and falls at it. Needs commanderFalls. */
  commanderFallsAt?: number;
  /** Id of the DivisionDef this regiment belongs to (Scenario.divisions). */
  division?: string;
  /** Regiment is hidden and inactive until this time (arrives at its position). */
  arrive?: number;
  /**
   * A reserve. When a regiment of its side nearby is broken or below 45%
   * strength, the reserve marches up and takes its place, and the tired
   * regiment falls back to where the reserve stood.
   */
  reserve?: boolean;
  /** Cap on marching speed in m/s, so a mixed column keeps together. Charges ignore it. */
  marchSpeed?: number;
}

export interface FactionDef {
  id: string;
  name: string;
  /** Faction colour, CSS hex. */
  color: string;
  /** Flag file name in public/art/flags (without .svg). */
  flag: string;
  /** Replace the flag's #7d1f5a field with the faction colour. */
  flagTint?: boolean;
  /** A flag made in the flag creator, drawn instead of the file. */
  design?: import('../scenarios/flagDesign').FlagDesign;
  side: number;
}

/** What covers the ground (TerrainDef.ground). */
export const GROUND = { open: 0, forest: 1, road: 2, bridge: 3, marsh: 4 } as const;

/** A place a side can win the battle by holding. */
export interface GoalDef {
  name: string;
  side: number;
  x: number; y: number; r: number;
  /** How long it has to be held without a break (seconds). */
  seconds: number;
}

export const WEATHERS = ['rain', 'fog', 'snow', 'night', 'sandstorm'] as const;
export interface WeatherDef {
  kind: (typeof WEATHERS)[number];
  from: number; to: number;
  /** Only drawn: no effect on ranges and marching (the battle's numbers already include it). */
  look?: boolean;
}

export interface TerrainDef {
  /** Per heightmap sample: what covers the ground there (GROUND). */
  ground?: Uint8Array;
  width: number;
  height: number;
  /** Heightmap resolution (samples per axis). */
  cols: number;
  rows: number;
  /** Elevation in metres, row-major, rows*cols. */
  elevation: Float32Array;
  seaLevel: number;
  /** Water below sea level is frozen (walkable but may crack). */
  frozen?: boolean;
  /** Total weight per square metre the ice can bear before cracking. */
  iceStrength?: number;
  /** If set, iceStrength applies only inside these thin-ice patches (x, y, radius in m),
   *  each one from `from` seconds on (ice cracked and weakened by the fighting). */
  thinIce?: { x: number; y: number; r: number; from?: number }[];
  /** Breakable fortifications: walls, palisades and gates. */
  works?: WorkDef[];
  /** Houses: nobody walks through them. */
  buildings?: BuildingDef[];
  /** Sandbag lines, each [x1,y1,x2,y2]: cover like a trench. */
  sandbags?: number[][];
  /** Impassable line segments (walls), each [x1,y1,x2,y2]. */
  walls?: number[][];
  /** Ground steeper than this (rise over run) cannot be climbed. */
  maxSlope?: number;
  /** Field trenches, each [x1,y1,x2,y2]. Drawn on the map; men standing in them take far less fire. They don't block movement. */
  trenches?: number[][];
  /** Barbed wire, each [x1,y1,x2,y2]. Drawn on the map; men crossing it are slowed to a crawl. */
  wire?: number[][];
  /** Real metres per world metre, for maps drawn at a reduced scale (1 = life size). Used for slopes and shading. */
  mapScale?: number;
}

/** A larger area made of provinces (HOI4's "states"); its name is written across the map when zoomed out. */
export interface RegionDef {
  id: string;
  name: string;
  /** Water region (sea, lake): its provinces cover water, and its name is drawn in italic blue. */
  water?: boolean;
}

/**
 * A named province. Provinces are drawn as cells around their seed point: every
 * spot belongs to the nearest seed of the same kind (land or water), with the
 * borders roughened by noise so they look hand-drawn.
 */
export interface ProvinceDef {
  name: string;
  /** Id of the region it belongs to. */
  region: string;
  /** Seed point in world metres. */
  x: number;
  y: number;
}

export interface ProvinceMapDef {
  regions: RegionDef[];
  provinces: ProvinceDef[];
  /** How far borders wander from straight lines, in metres (default 40). */
  wiggle?: number;
}

/** A division (or contingent / wing) grouping several regiments under one commander. */
export interface DivisionDef {
  id: string;
  name: string;
  /** Faction id; the division is listed under that faction's side. */
  faction: string;
  /** Commander's name; looked up in Scenario.commanders for title and bio. */
  commander?: string;
  /** Shown under the name when the commander has no CommanderDef entry. */
  commanderTitle?: string;
  /** One line shown in the order-of-battle panel. */
  note?: string;
}

/** A historical person, matched by name from armies, divisions and regiments. */
export interface CommanderDef {
  name: string;
  /** e.g. 'King of Sparta'. */
  title?: string;
  /** e.g. 'c. 540–480 BC'. */
  life?: string;
  /** Two or three sentences for the hover card. */
  bio?: string;
  /** What happened to him in this battle (shown after the battle ends too). */
  fate?: string;
}

/** Overall command of one side. */
export interface ArmyDef {
  side: number;
  name: string;
  commander?: string;
}

/** The sea side of a battle with ships. Sides are indexed as in FactionDef.side. */
export interface NavalDef {
  /** A sea breeze that raises a swell from `at` for `for` seconds, pushing tall ships at (wx, wy) m/s. */
  swell?: { at: number; for: number; wx: number; wy: number; text?: string };
  /** The way a beaten squadron of each side runs for the open sea. */
  flee?: { x: number; y: number }[][];
  /** Where each side's swimmers make for, and how fast (those of a side that can't swim barely move). */
  shore?: { x: number; y: number; speed: number }[];
}

export interface Scenario {
  naval?: NavalDef;
  /** A drifting poison gas cloud. */
  gas?: GasCloud;
  id: string;
  title: string;
  date: string;
  description: string;
  terrain: TerrainDef;
  factions: FactionDef[];
  regiments: RegimentDef[];
  /** Optional music file under /public/music. */
  music?: string;
  /** Narrated moments shown as captions. */
  events?: ScenarioEvent[];
  /** Short historical notes shown in the briefing. */
  notes?: string[];
  aftermath?: Aftermath;
  goals?: GoalDef[];
  weather?: WeatherDef[];
  /** Background ambience. */
  /** Names for the two sides in the HUD, e.g. ['Greeks', 'Persians']. */
  sideNames?: [string, string];
  /** The what-if changes in force, as shown to the player (scenarios/variants.ts). */
  whatIf?: string[];
  ambience?: 'sea' | 'wind' | 'ice';
  /** Side that wins when time runs out (e.g. defenders holding a pass). */
  /** `enemyBelow`: the winner has only won if no more than this share of the other side still stands (for attackers who have to take something). */
  timeLimit?: { seconds: number; winner: number; text: string; enemyBelow?: number };
  /**
   * Opening view: the point to centre on and the closest zoom (CSS px per metre). `span` is the width and height in metres
   * that must be visible beside the panels; smaller screens zoom out to fit it. Left out, it is what the zoom shows on a laptop.
   */
  camera?: { x: number; y: number; zoom: number; span?: [number, number] };
  /** Regiments whose survivors fight on, at their remaining strength, under the same name in another battle. */
  carryTo?: { battle: string; regiments: string[] };
  /** Named provinces and regions shown on the map. */
  provinces?: ProvinceMapDef;
  /** Multiplies every unit's speed, to compress long marches (e.g. 3 = marches take a third of the time). */
  speedFactor?: number;
  /** Multiplies missile ranges and spreads; for maps drawn at a reduced scale (e.g. 1/250). */
  rangeFactor?: number;
  /** Multiplies all damage (for maps drawn at a reduced scale, where one circle is a whole battalion). */
  damageFactor?: number;
  /** Draw soldiers this many times bigger (for maps drawn at a reduced scale). */
  spriteScale?: number;
  /** Overall commanders of each side (order-of-battle panel header). */
  armies?: ArmyDef[];
  /** Divisions; regiments join one with RegimentDef.division. */
  divisions?: DivisionDef[];
  /** Bios for named commanders, matched by name. */
  commanders?: CommanderDef[];
}
