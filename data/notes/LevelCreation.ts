/** All level definitions, keyed by their level ID in `levels.json`. */


/** 
 * For people who decide to look at the source code and read this, uh, hello! 
 * I make the levels in my pixel art program (https://100sidedice.github.io/The-Dicey-Sprite-and-Tile-Maker/), 
 * should also however work in tiled. Either one, zip world folder and import. 
 * **/


export type LevelCollection = Record<string, LevelParameters>;

/** Configuration shared by a level's map, entities, camera, and lighting. */
export interface LevelParameters {
    /** World/tileset key, worlds are: `world1`, `factory`, `spacestation`, `lavaworld`, `jungle`, `river` */
    world?: string;
    /** Top-left tile coordinate of this level in its world's tilemap. */
    origin: [x: number, y: number];
    /** Width and height of the playable view, in tiles. */
    size: [width: number, height: number];
    /** Source tileset tile size in pixels. */
    tileSize: number;
    /** Tilemap layer used for player and projectile collision, usually `blocks`. */
    collisionLayer: string;
    /** Whether entities can damage level scenery, such as TNT clearing `blockDecor`; defaults to true. */
    entityGriefing?: boolean;
    /** Player spawn coordinates relative to the level view, in tiles. */
    playerX: number;
    playerY: number;
    /** Player's starting charge amount. */
    startingCharge: number;
    /** Text shown as the level header. */
    text: string;
    /** Phone entities in this level. */
    phones: PhoneParameters[];
    /** Optional batteries placed in the level. */
    batteries?: BatteryParameters[];
    /** Optional enemies and other entities placed in the level. */
    entities?: EnemyParameters[];
    /** Optional playable regions connected to the main level view. */
    extensions?: LevelExtension[];
    /** Optional message played when entering this level. */
    message?: string;
    /** Optional message played after completing this level. */
    postMessage?: string;
    /**
     * Camera behavior. Omit to use the normal extension-peeking camera.
     * `follow` keeps the player centered while scrolling around the level.
     */
    cameraMode?: "follow";
    /** CSS color for the level header; defaults to translucent black. */
    labelColor?: string;
    /** Optional dynamic-lighting configuration. */
    lighting?: LevelLighting;
}

/** Coordinates on the level's tile grid. */
export interface TilePoint {
    x: number;
    y: number;
}

/** A phone and its destination or multi-level save settings. */
export interface PhoneParameters extends TilePoint {
    /** Charge needed to activate the phone. */
    maxCharge: number;
    /** Level ID to transition to when this phone activates. */
    goto?: number;
    /** World/tileset to load during the transition. */
    load?: string;
    /** Whether the phone participates in a multi-part level sequence. */
    multi?: boolean;
    /** Level IDs for which saved phone charge should be cleared. */
    saveUntil?: number[];
    /** Key used to restore this phone's charge between levels. */
    hash?: string;
}

/** A player-recharge battery. */
export interface BatteryParameters extends TilePoint {
    /** Charge level granted by the battery; defaults to 1. */
    amount?: number;
}

/** A generic level entity configuration. Fields vary by `type`. */
export interface EnemyParameters extends TilePoint {
    /** Entity type, such as `lava`, `rocktobot`, `tnt`, or `firefly`. */
    type: string;
    /** Movement speed, in tiles per update. */
    speed?: number;
    /** Optional waypoints for entities that follow a path. */
    path?: EnemyPathPoint[];
    /** Optional navigation graph for entities that use connected nodes. */
    nodes?: NavigationNode[];
    /** Direction for directional entities or robots. */
    dir?: -1 | 1 | "up" | "down" | "left" | "right";
    /** Attack animation/movement speed. */
    attackSpeed?: number;
    /** Level whose completion clears a TNT's saved explosion effect. */
    stayUntil?: number;
    /** Initial on/off state for switchable entities. */
    state?: number;
    /** Whether a one-way platform permits the player to fall through. */
    allowFall?: boolean;
    /** Movement or attack range, in tiles. */
    range?: number;
    /** Rotation in degrees. */
    rot?: number;
    /** Width of an entity or hazard, in tiles. */
    w?: number;
    /** Height of an entity or hazard, in tiles. */
    h?: number;
    /** Charge level that protects a player from a hazard. */
    immuneCharge?: number;
    /** Whether a robot attacks without waiting for a player to approach. */
    autofire?: boolean;
}

/** A path waypoint; rotation is optional for sprites that turn at corners. */
export interface EnemyPathPoint extends TilePoint {
    rot?: number;
}

/** A navigation node with optional links to neighboring nodes. */
export interface NavigationNode extends TilePoint {
    left?: TilePoint;
    right?: TilePoint;
    up?: TilePoint;
    down?: TilePoint;
}

/** An additional tilemap region adjoining one edge of the level. */
export interface LevelExtension {
    edge: "left" | "right" | "top" | "bottom";
    /** Extension depth, in tiles. */
    size: number;
}

/** Dynamic lighting options for one level. */
export interface LevelLighting {
    /** Set to false to disable lighting; defaults to enabled when configured. */
    enabled?: boolean;
    /**
     * Ambient brightness from 0 (dark) to 1 (fully lit).
     * @default The lighting system's ambient floor.
     */
    ambient?: number;
    /**
     * Fraction from 0 to 1 of eligible background tiles to populate with fireflies.
     * Eligible tiles have a non-empty `bg` tile, no collision tile, and lie
     * within the level or one of its declared extensions. The selected count
     * is rounded to the nearest whole tile.
     * @default 0
     */
    fireflyDensity?: number;
    /** Per-source radius/intensity overrides; omitted values use source defaults. */
    lights?: Partial<Record<LightSourceKind, LightParameters>>;
}

/** Supported dynamic light sources and their default radius/intensity. */
export type LightSourceKind =
    | "player"       // 6 tiles / 0.95; radius increases by 1 while charged
    | "battery"      // 4 tiles / 0.75
    | "spawn"        // 2 tiles / 0.75
    | "roboGoober"   // 4 tiles / 0.65
    | "rocktobot"    // 4 tiles / 0.7
    | "lava"         // 5 tiles / 0.75
    | "firefly"      // 3 tiles / 0.4
    | "chargePulse"  // 1 tile / 1
    | "tntExplosion"; // 7 tiles / 1, active after detonation

/** Settings for a light source. */
export interface LightParameters {
    /** Set to false to disable this source type for the level. */
    enabled?: boolean;
    /** Flood radius in tiles; runtime rounds up and caps it at 24. */
    radius?: number;
    /** Light contribution from 0 (none) to 1 (full). */
    intensity?: number;
}
