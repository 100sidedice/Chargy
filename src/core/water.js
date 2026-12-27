/**
 * Prints a numeric grid as a readable 0/1 matrix.
 * @param {string} label
 * @param {Array<Uint8Array|number[]>} grid
 */
function printGrid(label, grid) {
	console.group(label);
	console.log(grid.map(row => Array.from(row).join(" ")).join("\n"));
	console.groupEnd();
}

export default class WaterManager {
	constructor(world) {
		this.world = world;
		this.simulation = null;
        this.simulationActive = false;
        this.solidMask = null;
        this.onComplete = null;
        this.lastStep = 0;
        this.stepCount = 0;
        this.backups = new Map();
        this.tileTypes = [];
        this.pad = null;
        this.lavaFlow = false;
	}

	/**
	 * Builds level-sized water and collision-mask grids.
	 * @param {object} level
	 * @returns {{water: Uint8Array[], mask: Uint8Array[]}|null}
	 */
	getWater(level) {
		const tilemap = this.world.tilemap;
		if (!tilemap || !level) return null;

		const waterLayer = tilemap.layers.water1;
		const blocksLayer = tilemap.layers.blocks;
		if (!waterLayer || !blocksLayer) return null;
        
		const { origin, size } = level;
        
		if (!Array.isArray(origin) || !Array.isArray(size) ||
        !Number.isInteger(origin[0]) || !Number.isInteger(origin[1]) ||
        !Number.isInteger(size[0]) || !Number.isInteger(size[1]) ||
        size[0] <= 0 || size[1] <= 0) {
            throw new Error("Water requires a level with a valid origin and size");
		}
        
		const offset = this.world.getWorldExtensionOffsets?.(this.world.world) ?? { x: 0, y: 0 };
		const pad = this.world.getPadding(level);
		const width = size[0] + pad.left + pad.right;
		const height = size[1] + pad.top + pad.bottom;
		const mapWidth = waterLayer.width;
		const mapHeight = waterLayer.height;
        
		for (const layer of [waterLayer, blocksLayer]) {
            if (layer.tiles.length !== layer.width * layer.height ||
                layer.width !== mapWidth || layer.height !== mapHeight) {
                throw new Error("Water and blocks layers must have matching dimensions");
            }
        }
            
		const water = Array.from({ length: height }, () => new Uint8Array(width));
		const mask = Array.from({ length: height }, () => new Uint8Array(width));
        
		let containsWater = false;
        
		for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const tileX = origin[0] + offset.x - pad.left + x;
				const tileY = origin[1] + offset.y - pad.top + y;
                
				if (tileX < 0 || tileY < 0 || tileX >= mapWidth || tileY >= mapHeight) {
                    mask[y][x] = 1; // Treat out-of-bounds as solid
					continue;
				}
                
				const index = tileY * mapWidth + tileX;
				const tileId = waterLayer.tiles[index];
                
				mask[y][x] = blocksLayer.tiles[index] !== 0 ? 1 : 0;
				water[y][x] = tileId !== 0 ? 1 : 0;
                
				if (water[y][x]) containsWater = true;
			}
		}
        
		// Sprites that block water
		for (const type of ["glass", "tnt", "oneway_locked"]) {
            for (const entity of this.world.getEntities(type)) {
                const x = Math.floor(entity.x) + pad.left;
				const y = Math.floor(entity.y) + pad.top;
                
				if (mask[y]?.[x] !== undefined) mask[y][x] = 1;
			}
		}

		return containsWater ? { water, mask, pad } : null;
	}

    /**
	 * Checks whether a level-relative coordinate is in water.
	 * @param {number} x
	 * @param {number} y
	 * @param {object} waterData
	 * @returns {boolean}
	 */
	coordInWater(x, y, waterData) {
		const { water, pad } = waterData;
		return water[y+pad.top]?.[x+pad.left]===1;
	}
    
    /**
	 * Checks whether two water coordinates belong to the same connected region.
	 * @param {number} x1
	 * @param {number} y1
	 * @param {number} x2
	 * @param {number} y2
	 * @param {object} waterData
	 * @returns {boolean}
	 */
	compareRegions(x1, y1, x2, y2, waterData) {
		if (!this.coordInWater(x1, y1, waterData) || !this.coordInWater(x2, y2, waterData)) {
			return false;
		}

		const { water, pad } = waterData;
		const targetX = x2 + pad.left;
		const targetY = y2 + pad.top;
		const visited = new Set();
		const stack = [[x1 + pad.left, y1 + pad.top]];

		while (stack.length) {
			const [cx, cy] = stack.pop();
			const key = `${cx},${cy}`;

			if (visited.has(key)) continue;
			visited.add(key);

			if (cx === targetX && cy === targetY) return true;

			for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
				if (water[ny]?.[nx] === 1) stack.push([nx, ny]);
			}
		}

		return false;
	}

    /**
	 * Updates player water interactions and battery charging.
	 */
	update() {
        if (window.flightMode) return;
		const level = this.world.levelData[this.world.level];
		const waterData = this.getWater(level);

        this.updateWaterButtons(waterData);
		if (!waterData) return;

		const batteries = this.world.getEntities("battery");
		const disks = this.world.getEntities("disk");
        const lava = this.world.getEntities("lava");
        if (!this.simulationActive) {
            const connects = (x, y, target) => this.compareRegions(x, y, Math.floor(target.x), Math.floor(target.y), waterData);

            for (const player of Object.values(this.world.players)) {
                const x = Math.round(player.x);
                const y = Math.round(player.y);

                if (!this.coordInWater(x, y, waterData)) continue;

                const touching = lava.filter(lavaSpawn => connects(x, y, lavaSpawn));

                if (touching.length) {
                    // Lava never conducts
                    const deadly = touching.some(lavaSpawn => player.charge <= (lavaSpawn.immunity ?? 2));
                    if (deadly && !window.flightMode) {
                        player.kill({ resetPhones: true, resetCharge: false, sprite: null }, 0);
                        this.reset();
                        break;
                    }
                    continue;
                }

                for (const battery of batteries) {
                    if (connects(x, y, battery)) player.setCharge(battery.amount, "#41c9ff");
                }
                for (const phone of Object.values(this.world.phones ?? {})) {
                    if (connects(x, y, phone)) phone.connectSource(player);
                }
            }

            for (const disk of disks) {
                const x = Math.floor(disk.x+0.1);
                const y = Math.floor(disk.y+0.1);

                if (!this.coordInWater(x, y, waterData)) continue;
                if (lava.some(lavaSpawn => connects(x, y, lavaSpawn))) continue;

                for (const battery of batteries) {
                    if (connects(x, y, battery)) {
                        console.log("in water")
                        disk.setCharge(battery.amount, "#41c9ff");
                    }
                }
                for (const phone of Object.values(this.world.phones ?? {})) {
                    if (connects(x, y, phone)) phone.connectSource(disk);
                }
            }
        }
    
        this.updateSimulation();

        // Lava flow
        if (!this.simulationActive || !this.lavaFlow) return;
        // When batteries are in lava, they upgrade.
        const inFlow = entity => this.simulation[Math.floor(entity.y) + this.pad.top]?.[Math.floor(entity.x) + this.pad.left] === 1;
        for (const battery of batteries) {
            if (!inFlow(battery)) continue;
            battery.shield();
        }
        // I think this is quite clear on what this code does.
        const victims = Object.values(this.world.players ?? {}).filter(player =>
            this.simulation[Math.floor(player.y) + this.pad.top]?.[Math.floor(player.x) + this.pad.left] === 1
        );
        if (!victims.length) return;
        for (const player of victims) {
            console.log(this.lavaFlow);
            const immunity = this.lavaFlow.immunity ?? 1;
            if (player.charge >= immunity) continue; // Overcharged players are immune to lava.
            player.kill({resetPhones:true,resetCharge:false,sprite:"lava"},0);
            this.reset();
        }
        this.reset();
	}

    getGridStart(level, pad) {
        const offset = this.world.getWorldExtensionOffsets?.(this.world.world) ?? { x: 0, y: 0 };
        return {
            x: level.origin[0] + offset.x - pad.left,
            y: level.origin[1] + offset.y - pad.top
        };
    }

    /**
     * Works out each water layer's surface and body IDs from the pump-connected area.
     */
    getTileTypes(region, level, pad) {
        const start = this.getGridStart(level, pad);
        const types = [];

        for (const name of ["water1", "water2"]) {
            const layer = this.world.tilemap.layers[name];
            if (!layer) continue;

            const idAt = (x, y) => region[y]?.[x] ? layer.tiles[(start.y + y) * layer.width + start.x + x] : 0;

            const ids = new Set();
            let top = null;
            let body,surface = 0;

            for (let y = 0; y < region.length; y++) {
                for (let x = 0; x < region[y].length; x++) {
                    const id = idAt(x, y);
                    if (!id) continue;
                    ids.add(id);

                    if (top === null) {
                        top = y;
                        surface = id;
                    }

                    // Prefer a top-row column that also has water below it
                    if (y === top && !body && idAt(x, y + 1)) {
                        surface = id;
                        body = idAt(x, y + 1);
                    }
                }
            }

            if (!surface) continue; // This layer has no water in the area

            body ||= surface + 1;
            ids.add(surface).add(body);
            types.push({ name, surface, body, ids });
        }

        return types;
    }

	startSimulation(wx, wy, onComplete = null, blocked = []) {
        if (this.simulationActive) {
            console.warn("Water simulation is already active.");
            return false;
        }
        const abort = () => (onComplete?.(), false);

        const level = this.world.levelData[this.world.level];
        const waterData = this.getWater(level);
        if (!waterData) return abort();

        const { water, mask, pad } = waterData;
        // Add the extra blocked tiles to the collision mask
        for (const tile of blocked) {
            const bx = Math.floor(tile.x) + pad.left;
            const by = Math.floor(tile.y) + pad.top;
            if (mask[by]?.[bx] !== undefined) mask[by][bx] = 1;
        }

        const x = Math.floor(wx), y = Math.floor(wy);
        if (!this.coordInWater(x, y, waterData) || mask[y + pad.top][x + pad.left]) return abort();

        // Keep only the water connected to the pump
        const region = water.map(row => new Uint8Array(row.length));
        const stack = [[x + pad.left, y + pad.top]];
        while (stack.length) {
            const [cx, cy] = stack.pop();
            if (!water[cy]?.[cx] || mask[cy][cx] || region[cy][cx]) continue;
            region[cy][cx] = 1;
            stack.push([cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]);
        }

        // Unconnected water counts as solid
        const solid = mask.map((row, r) => Uint8Array.from(row, (wall, c) => wall || (water[r][c] && !region[r][c]) ? 1 : 0));
        if (window.debugWater) this.debugStart(x, y, water, region, solid);

        // Remember the original tiles so a level reset can restore them
        for (const name of ["water1", "water2"]) {
            const tiles = this.world.tilemap.layers[name]?.tiles;
            if (tiles && !this.backups.has(tiles)) this.backups.set(tiles, tiles.slice());
        }

        Object.assign(this, {
            simulation: region,
            solidMask: solid,
            pad,
            onComplete,
            tileTypes: this.getTileTypes(region, level, pad),
            lavaFlow: this.world.getEntities("lava").some(lava => region[Math.floor(lava.y) + pad.top]?.[Math.floor(lava.x) + pad.left] === 1),
            lastStep: performance.now(),
            stepCount: 0,
            simulationActive: true
        });
        return true;
    }

    debugStart(x, y, water, region, solid) {
        console.log("Starting water simulation at:", x, y);
        printGrid("Step 1: Pump-connected water (1 = water)", region);
        printGrid("Step 2: Solid mask (1 = solid)", solid);
        printGrid(
            "Step 3: Combined (~ pump water, w other water, # solid, . empty)",
            solid.map((row, r) => Array.from(row, (wall, c) => wall ? "#" : region[r][c] ? "~" : water[r][c] ? "w" : "."))
        );
    }

    updateWaterButtons(waterData) {
        const held = waterData && this.world.getEntities("button").find(button =>
            this.coordInWater(Math.floor(button.x), Math.floor(button.y), waterData)
        );

        this.world.waterHeld = !!held;
    }

    updateSimulation() {
        const now = performance.now();
        if (!this.simulationActive || now - this.lastStep < 150) return;
        this.lastStep = now;

        const grid = this.simulation;
        // Packing columns to ints so we can do bitwise opps.
        const pack = (row, test) => row.reduce((bits, cell, x) => x > 0 && x < row.length - 1 && test(cell) ? bits | (1 << (x - 1)) : bits, 0);
        const water = Array.from(grid, row => pack(row, cell => cell));
        const pass = Array.from(this.solidMask, row => pack(row, cell => !cell));
        let moved = false;

        // Bottom-up, cells move once per step at most.
        for (let y = grid.length - 2; y > 0; y--) {
            // Fall
            const fall = water[y] & pass[y + 1] & ~water[y + 1];
            water[y] ^= fall;
            water[y + 1] |= fall;

            // Slide toward the nearest unclaimed drop
            const space = pass[y] & ~water[y];
            const drops = pass[y + 1] & ~water[y + 1];
            let right = water[y], left = water[y], goRight = 0, goLeft = 0, claimed = 0;

            for (let d = 1; right | left; d++) {
                right = (right << 1) & space;
                left = (left >>> 1) & space;

                let hit = right & drops;
                right ^= hit;
                const r = ((hit & ~claimed) >>> d) & ~(goRight | goLeft);
                goRight |= r;
                claimed |= r << d;

                hit = left & drops;
                left ^= hit;
                const l = ((hit & ~claimed) << d) & ~(goRight | goLeft);
                goLeft |= l;
                claimed |= l >>> d;
            }

            water[y] = (water[y] & ~(goRight | goLeft)) | (goRight << 1) | (goLeft >>> 1);
            moved ||= (fall | goRight | goLeft) !== 0;
        }

        if (!moved && !this.drain(water, pass)) {
            this.simulationActive = false;
            if (window.debugWater) console.log(`Water settled after ${this.stepCount} steps.`);
            this.onComplete?.(grid);
            return;
        }

        grid.forEach((row, y) => {
            for (let x = 1; x < row.length - 1; x++) row[x] = (water[y] >>> (x - 1)) & 1;
        });
        this.stepCount++;
        this.writeTiles();

        if (window.debugWater) {
            printGrid(`Step ${this.stepCount}`, grid.map((row, y) => Array.from(row, (cell, x) => this.solidMask[y][x] ? "#" : cell ? "~" : ".")));
        }
    }

    drain(water, pass) {
        const dead = []; // cells reached by failed searches
        for (let y = 1; y < water.length - 1; y++) {
            for (let rest = water[y]; rest; rest &= rest - 1) {
                const source = rest & -rest;
                let row, target;

                for (let r = y, reach = source & ~dead[y]; reach; reach &= pass[++r]) {
                    while (reach !== (reach |= ((reach << 1) | (reach >>> 1)) & pass[r])); // spread
                    dead[r] |= reach;
                    const empty = reach & ~water[r];
                    if (r > y && empty) [row, target] = [r, empty & -empty];
                }

                if (target) {
                    water[y] ^= source;
                    water[row] |= target;
                    return true;
                }
            }
        }
        return false;
    }

    writeTiles() {
        const { tilemap, region, levelData } = this.world;
        const level = levelData[this.world.level];
        const pad = this.world.getPadding(level);
        const start = this.getGridStart(level, pad);
        const grid = this.simulation;
        for (const { name, surface, body, ids } of this.tileTypes) {
            const layer = tilemap.layers[name];

            for (let y = 0; y < grid.length; y++) {
                for (let x = 0; x < grid[y].length; x++) {
                    if (this.solidMask[y][x]) continue;
                    const index = (start.y + y) * layer.width + start.x + x;
                    if (grid[y][x]) layer.tiles[index] = grid[y - 1]?.[x] ? body : surface;
                    else if (ids.has(layer.tiles[index])) layer.tiles[index] = 0;
                }
            }

            region.images[name]?.close();
            region.images[name] = tilemap.createRegionImage(region, [name]);
        }
    }

    reset() {
        
        // Redraw the water from the restored tiles
        const changed = this.backups.size > 0;
        if (!changed) return;
        
        for (const [tiles, original] of this.backups) {
            original.forEach((id, i) => tiles[i] = id);
        }
        this.backups.clear();
        this.tileTypes = [];
        this.simulationActive = false;
        this.simulation,this.solidMask,this.onComplete = null;
        this.lavaFlow = null;
        const { tilemap, region } = this.world;
        for (const name of ["water1", "water2"]) {
            if (!tilemap.layers[name]) continue;
            region.images[name]?.close();
            region.images[name] = tilemap.createRegionImage(region, [name]);
        }
    }
}