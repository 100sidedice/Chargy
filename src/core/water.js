
/**
 * Collects tile IDs from nested water tile configuration.
 * @param {*} value
 * @returns {number[]}
 */
function getTileIds(value) {
	if (Number.isInteger(value)) return [value];
	if (!value || typeof value !== "object") return [];
	return Object.values(value).flatMap(getTileIds);
}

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
	}

	/**
	 * Builds level-sized water and collision-mask grids.
	 * @param {object} level
	 * @returns {{water: Uint8Array[], mask: Uint8Array[], waterTiles: object}|null}
	 */
	getWater(level) {
		const tilemap = this.world.tilemap;
		if (!tilemap || !level) return null;

		const waterLayer = tilemap.layers.water1;
		const blocksLayer = tilemap.layers.blocks;
		if (!waterLayer || !blocksLayer) return null;

		const waterTiles = level.waterTiles;
		const tileIds = waterTiles ? new Set(getTileIds(waterTiles)) : null;
		if (tileIds?.size === 0) return null;

		const { origin, size } = level;

		if (!Array.isArray(origin) || !Array.isArray(size) ||
			!Number.isInteger(origin[0]) || !Number.isInteger(origin[1]) ||
			!Number.isInteger(size[0]) || !Number.isInteger(size[1]) ||
			size[0] <= 0 || size[1] <= 0) {
			throw new Error("Water requires a level with a valid origin and size");
		}

		const offset = this.world.getWorldExtensionOffsets?.(this.world.world) ?? { x: 0, y: 0 };
		const mapWidth = waterLayer.width;
		const mapHeight = waterLayer.height;

		for (const layer of [waterLayer, blocksLayer]) {
			if (layer.tiles.length !== layer.width * layer.height ||
				layer.width !== mapWidth || layer.height !== mapHeight) {
				throw new Error("Water and blocks layers must have matching dimensions");
			}
		}

		const water = Array.from({ length: size[1] }, () => new Uint8Array(size[0]));
		const mask = Array.from({ length: size[1] }, () => new Uint8Array(size[0]));

		let containsWater = false;
		let outOfBounds = 0;

		for (let y = 0; y < size[1]; y++) {
			for (let x = 0; x < size[0]; x++) {
				const tileX = origin[0] + offset.x + x;
				const tileY = origin[1] + offset.y + y;

				if (tileX < 0 || tileY < 0 || tileX >= mapWidth || tileY >= mapHeight) {
                    mask[y][x] = 1; // Treat out-of-bounds as solid
					outOfBounds++;
					continue;
				}

				const index = tileY * mapWidth + tileX;
				const tileId = waterLayer.tiles[index];

				mask[y][x] = blocksLayer.tiles[index] !== 0 ? 1 : 0;
				water[y][x] = tileIds ? (tileIds.has(tileId) ? 1 : 0) : (tileId !== 0 ? 1 : 0);

				if (water[y][x]) containsWater = true;
			}
		}

        // Sprites that block water
        const blockingTypes = ["glass","tnt"];

        for (const type of blockingTypes) {
            const entities = this.world.getEntities(type);
            for (const entity of this.world.getEntities(type)) {
                const x = Math.floor(entity.x);
                const y = Math.floor(entity.y);

                if (mask[y]?.[x] !== undefined) mask[y][x] = 1;
            }
        }

		if (window.debugWater) {
			console.group("Water grid diagnostics");
			console.log("Level origin:", origin);
			console.log("Level size:", size);
			console.log("World offset:", offset);
			console.log("Tilemap dimensions:", mapWidth, mapHeight);
			console.log("Configured water IDs:", tileIds ? [...tileIds] : "All non-zero IDs");
			console.log("Out-of-bounds tiles:", outOfBounds);
			console.log("Contains water:", containsWater);
			printGrid("Water tiles (1 = water)", water);
			printGrid("Collision mask (1 = solid block)", mask);
			const uniqueWaterTiles = new Set();

			for (let y = 0; y < mapHeight; y++) {
				for (let x = 0; x < mapWidth; x++) {
					const index = y * mapWidth + x;
					const tileId = waterLayer.tiles[index];
					if (tileId !== 0) uniqueWaterTiles.add(tileId);
				}
			}

			console.log("Unique water tile IDs:", [...uniqueWaterTiles].sort((a, b) => a - b));
			console.groupEnd();
		}

		return containsWater ? { water, mask, waterTiles } : null;
	}

	/**
	 * Checks whether a level-relative coordinate is in water.
	 * @param {number} x
	 * @param {number} y
	 * @param {object} waterData
	 * @returns {boolean}
	 */
	coordInWater(x, y, waterData) {
		const water = waterData.water;

		if (!water.length || y < 0 || y >= water.length || x < 0 || x >= water[0].length) {
			return false;
		}

		return water[y][x] === 1;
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

		const water = waterData.water;
		const visited = new Set();
		const stack = [[x1, y1]];

		while (stack.length) {
			const [cx, cy] = stack.pop();
			const key = `${cx},${cy}`;

			if (visited.has(key)) continue;
			visited.add(key);

			if (cx === x2 && cy === y2) return true;

			for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
				if (ny < 0 || ny >= water.length || nx < 0 || nx >= water[0].length) continue;
				if (water[ny][nx] === 1) stack.push([nx, ny]);
			}
		}

		return false;
	}

	/**
	 * Updates player water interactions and battery charging.
	 */
	update() {
		const debug = !!window.debugWater;
		const level = this.world.levelData[this.world.level];
		const waterData = this.getWater(level);

		if (debug) window.debugWater = false;
        this.updateWaterButtons(waterData);
		if (!waterData) {
			if (debug) console.warn("WaterManager: no water data generated.");
			return;
		}

		const batteries = this.world.getEntities("");
		const disks = this.world.getEntities("disk");
        if (!this.simulationActive){
            for (const player of Object.values(this.world.players ?? {})) {
                const x = Math.floor(player.x);
                const y = Math.floor(player.y);
    
                if (!this.coordInWater(x, y, waterData)) continue;
    
                for (const battery of batteries) {
                    const connected = this.compareRegions(x, y, Math.floor(battery.x), Math.floor(battery.y), waterData);
                    if (connected) player.setCharge(battery.amount, "#41c9ff");
                }
    
                for (const phone of Object.values(this.world.phones ?? {})) {
                    const connected = this.compareRegions(x, y, Math.floor(phone.x), Math.floor(phone.y), waterData);
                    if (connected) phone.connectSource(player);
                }
            }
    
            for (const disk of disks) {
                const x = Math.floor(disk.x);
                const y = Math.floor(disk.y);
    
                if (!this.coordInWater(x, y, waterData)) continue;
    
                for (const battery of batteries) {
                    const connected = this.compareRegions(x, y, Math.floor(battery.x), Math.floor(battery.y), waterData);
                    if (connected) disk.setCharge(battery.amount, "#41c9ff");
                }
    
                for (const phone of Object.values(this.world.phones ?? {})) {
                    const connected = this.compareRegions(x, y, Math.floor(phone.x), Math.floor(phone.y), waterData);
                    if (connected) phone.connectSource(disk);
                }
            }
        }
        
    
        this.updateSimulation();
	}
    updateWaterButtons(waterData) {
        const held = waterData && this.world.getEntities("button").find(button =>
            this.coordInWater(Math.floor(button.x), Math.floor(button.y), waterData)
        );

        this.world.waterHeld = !!held;
    }

	/**
     * Starts a fluid simulation from a water coordinate.
     * @param {number} wx
     * @param {number} wy
     * @param {Function|null} onComplete
     * @returns {boolean}
     */
    startSimulation(wx, wy, onComplete = null) {
        if (this.simulationActive) {
            console.warn("Water simulation is already active.");
            return false;
        }

        const level = this.world.levelData[this.world.level];
        const waterData = this.getWater(level);
        const x = Math.floor(wx);
        const y = Math.floor(wy);

        if (!waterData || !this.coordInWater(x, y, waterData) || waterData.mask[y][x]) {
            onComplete?.();
            return false;
        }

        const { water, mask } = waterData;
        const height = water.length;
        const width = water[0].length;

        // Step 1: keep only the water connected to the pump.
        // The region grid also serves as the "visited" record.
        const region = water.map(row => new Uint8Array(row.length));
        const stack = [[x, y]];

        while (stack.length) {
            const [cx, cy] = stack.pop();
            if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
            if (region[cy][cx] || !water[cy][cx] || mask[cy][cx]) continue;

            region[cy][cx] = 1;
            stack.push([cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]);
        }

        // Step 2: copy the solid blocks.
        const solid = mask.map((row, r) =>
            Uint8Array.from(row, (isSolid, c) => isSolid || (water[r][c] && !region[r][c]) ? 1 : 0)
        );

        // Step 3: overlay everything so it can be checked against the level.
        const view = solid.map((row, r) => Array.from(row, (isSolid, c) =>
            isSolid ? "#" : region[r][c] ? "~" : water[r][c] ? "w" : "."
        ));
        if (window.debugWater) {
            console.log("Starting water simulation at:", x, y);
            printGrid("Step 1: Pump-connected water (1 = water)", region);
            printGrid("Step 2: Solid mask (1 = solid)", solid);
            printGrid("Step 3: Combined (~ pump water, w other water, # solid, . empty)", view);
        }

        this.lastStep = performance.now();
        this.stepCount = 0;

        // Remember the original tiles so a level reset can restore them
        for (const name of ["water1", "water2"]) {
            const tiles = this.world.tilemap.layers[name]?.tiles;
            if (tiles && !this.backups.has(tiles)) this.backups.set(tiles, tiles.slice());
        }
        this.simulation = region;
        this.solidMask = solid;
        this.onComplete = onComplete;
        this.simulationActive = true;
        return true;
    }

    updateSimulation() {
        if (!this.simulationActive) return;

        const now = performance.now();
        if (now - this.lastStep < 150) return; // ms per step
        this.lastStep = now;

        const grid = this.simulation;
        const solid = this.solidMask;
        const height = grid.length;
        const width = grid[0].length;
        const empty = (x, y) => x >= 0 && x < width && y >= 0 && y < height && !grid[y][x] && !solid[y][x];

        let falls = 0;
        let slides = 0;

        // Bottom-up, so each cell moves at most once per step
        for (let y = height - 1; y >= 0; y--) {
            // 1. Fall
            for (let x = 0; x < width; x++) {
                if (grid[y][x] && empty(x, y + 1)) {
                    grid[y][x] = 0;
                    grid[y + 1][x] = 1;
                    falls++;
                }
            }

            // 2. Find the nearest drop on each side of the remaining water
            const options = [];
            for (let x = 0; x < width; x++) {
                if (!grid[y][x]) continue;

                for (const dir of [-1, 1]) {
                    for (let tx = x + dir; empty(tx, y); tx += dir) {
                        if (empty(tx, y + 1)) {
                            options.push({ x, dir, target: tx, distance: Math.abs(tx - x) });
                            break;
                        }
                    }
                }
            }

            // 3. Closest water claims each drop, so two cells don't chase it
            options.sort((a, b) => a.distance - b.distance);
            const movers = new Set();
            const claimed = new Set();

            for (const { x, dir, target } of options) {
                if (movers.has(x) || claimed.has(target)) continue;
                movers.add(x);
                claimed.add(target);
                grid[y][x] = 0;
                grid[y][x + dir] = 1;
                slides++;
            }
        }
        const drained = falls + slides === 0 && this.drain() ? 1 : 0;

        if (falls + slides + drained === 0) {
            this.simulationActive = false;
            if (window.debugWater){
                console.log(`Water settled after ${this.stepCount} steps.`);
            }
            this.onComplete?.(grid);
            return;
        }
        
        this.stepCount++;
        this.writeTiles();
        if (window.debugWater){
            const view = grid.map((row, y) =>
                Array.from(row, (cell, x) => solid[y][x] ? "#" : cell ? "~" : ".")
            );
            printGrid(`Step ${this.stepCount}: ${falls} fell, ${slides} slid, ${drained} drained`, view);
        }
    }
    drain() {
        const grid = this.simulation;
        const solid = this.solidMask;

        // Highest water gets first chance
        for (let y = 0; y < grid.length; y++) {
            for (let x = 0; x < grid[y].length; x++) {
                if (!grid[y][x]) continue;

                const queue = [[x, y]];
                const visited = new Set([`${x},${y}`]);
                let target = null;

                // The queue grows as we walk it (breadth-first)
                for (const [cx, cy] of queue) {
                    // Lowest empty cell wins; ties go to the shortest path
                    if (!grid[cy][cx] && cy > y && (!target || cy > target[1])) {
                        target = [cx, cy];
                    }

                    for (const [nx, ny] of [[cx, cy + 1], [cx - 1, cy], [cx + 1, cy]]) {
                        const key = `${nx},${ny}`;
                        if (solid[ny]?.[nx] !== 0 || visited.has(key)) continue;
                        visited.add(key);
                        queue.push([nx, ny]);
                    }
                }

                if (target) {
                    grid[y][x] = 0;
                    grid[target[1]][target[0]] = 1;
                    return true;
                }
            }
        }

        return false;
    }

    writeTiles() {
        const { tilemap, region, levelData } = this.world;
        const level = levelData[this.world.level];
        const ids = level.waterTiles;
        if (!ids) return;

        const waterIds = new Set(getTileIds(ids));
        const offset = this.world.getWorldExtensionOffsets?.(this.world.world) ?? { x: 0, y: 0 };
        const grid = this.simulation;

        for (const [name, surface, body] of [
            ["water1", ids.surface, ids.body],
            ["water2", ids.surface2, ids.body2]
        ]) {
            const layer = tilemap.layers[name];
            if (!layer) continue;

            for (let y = 0; y < grid.length; y++) {
                for (let x = 0; x < grid[y].length; x++) {
                    if (this.solidMask[y][x]) continue;

                    const index = (level.origin[1] + offset.y + y) * layer.width
                        + level.origin[0] + offset.x + x;

                    if (grid[y][x]) {
                        layer.tiles[index] = grid[y - 1]?.[x] ? body : surface;
                    } else if (waterIds.has(layer.tiles[index])) {
                        layer.tiles[index] = 0;
                    }
                }
            }

            region.images[name]?.close();
            region.images[name] = tilemap.createRegionImage(region, [name]);
        }
    }

    reset() {
        for (const [tiles, original] of this.backups) {
            original.forEach((id, i) => tiles[i] = id);
        }
        this.backups.clear();
        this.simulationActive = false;
        this.simulation = null;
        this.solidMask = null;
        this.onComplete = null;
    }
}
