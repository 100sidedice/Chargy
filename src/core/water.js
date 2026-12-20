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
	}

    /**
     * Builds level-sized water and collision-mask grids.
     * @param {object} level
     * @returns {{water: number[][], mask: number[][], waterTiles: object}|null}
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

        // Translate level coordinates into unified tilemap coordinates.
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
        if (!waterData) {
            if (debug) console.warn("WaterManager: no water data generated.");
            return;
        }

        const batteries = this.world.getEntities("");

        for (const player of Object.values(this.world.players ?? {})) {
            const x = Math.floor(player.x);
            const y = Math.floor(player.y);
            const inWater = this.coordInWater(x, y, waterData);

            if (debug) {
                console.log("Player:", {
                    position: [player.x, player.y],
                    tile: [x, y],
                    inWater
                });
            }

            if (!inWater) continue;

            for (const battery of batteries) {
                const batteryX = Math.floor(battery.x);
                const batteryY = Math.floor(battery.y);
                const connected = this.compareRegions(x, y, batteryX, batteryY, waterData);

                if (debug) {
                    console.log("Battery:", {
                        position: [battery.x, battery.y],
                        tile: [batteryX, batteryY],
                        inWater: this.coordInWater(batteryX, batteryY, waterData),
                        connected
                    });
                }

                if (connected) player.setCharge(battery.amount, "#41c9ff");
            }
        }

        if (debug) console.log("Detected batteries:", batteries.length);
    }
}