
export default class Tilemap {
	constructor() {
		this.layers = {};
		this.cachedRegions = {};
		this.tileset = null;
	}

	/**
	 * Loads TMX layer data and the tileset image.
	 * @param {string} tmx - TMX XML document.
	 * @param {Blob|ImageBitmap} tilesetImage - Tileset image source.
	 * @param {number} tilesize - Tile dimensions in pixels.
	 */
	async preload(tmx, tilesetImage, tilesize = 16) {
		const parser = new DOMParser();
		const xml = parser.parseFromString(tmx, "text/xml");
		const layers = xml.getElementsByTagName("layer");

		for (const layer of layers) {
			const name = layer.getAttribute("name");
			const width = parseInt(layer.getAttribute("width"), 10);
			const height = parseInt(layer.getAttribute("height"), 10);
			const data = layer.querySelector("data").textContent.trim();
			const firstgid = parseInt(layer.getAttribute("firstgid"), 10) || 1;
			const tiles = data.split(",").map(Number).filter(Number.isFinite);
			this.layers[name] = {firstgid, width, height, tiles};
		}

		this.tileset = {
			firstgid: 1,
			image: await createImageBitmap(tilesetImage),
			tileSize: tilesize,
			columns: 0
		};

		this.tileset.columns = this.tileset.image.width / tilesize;
	}

	/**
	 * Extracts a region from the loaded tilemap.
	 * @param {number[]} origin - Region starting tile coordinates.
	 * @param {number[]} size - Region dimensions in tiles.
	 * @param {number} tilesize - Tile dimensions in pixels.
	 * @param {string[]} layers - Layers to extract.
	 * @param {boolean} returnTiles - Whether to include tile arrays.
	 * @param {boolean} returnImage - Whether to render a bitmap.
	 * @param {boolean} cache - Whether to cache the region.
	 * @param {string|null} cacheKey - Region cache identifier.
	 * @returns {object} Extracted region.
	 */
	pushRegion(origin = [0, 0], size = [16, 9], tilesize = 16, layers = ["bg"], returnTiles = true, returnImage = true, cache = false, cacheKey = null) {
		const [w, h] = size;

		const region = {
			origin,
			width: w,
			height: h,
			tileSize: tilesize
		};

		if (!returnImage && !returnTiles) return region;

		if (returnTiles) {
			region.layers = {};

			for (const name of layers) {
				const layerData = this.layers[name];
				const tiles = new Array(w * h).fill(0);

				if (layerData) {
					for (let y = 0; y < h; y++) {
						const tileY = origin[1] + y;
						if (tileY < 0 || tileY >= layerData.height) continue;

						const startX = Math.max(0, -origin[0]);
						const endX = Math.min(w, layerData.width - origin[0]);
						const sourceOffset = tileY * layerData.width + origin[0];
						const targetOffset = y * w;

						for (let x = startX; x < endX; x++) {
							tiles[targetOffset + x] = layerData.tiles[sourceOffset + x];
						}
					}
				}

				region.layers[name] = tiles;
			}
		}

		if (returnImage) region.image = this.createRegionImage(region, layers);
		if (cache && cacheKey) this.cachedRegions[cacheKey] = region;
		
		return region;
	}

	/**
	 * Creates a bitmap containing the requested region layers.
	 * @param {object} region - Region dimensions and origin.
	 * @param {string[]} layers - Tilemap layers to render.
	 * @returns {ImageBitmap} Rendered region bitmap.
	 */
	createRegionImage(region, layers) {
		if (!this.tileset?.image || !this.tileset.columns) {
			throw new Error("Cannot create region image before the tilemap tileset has loaded.");
		}

		const { width, height, tileSize, origin } = region;
		const offscreen = new OffscreenCanvas(width * tileSize, height * tileSize);
		const ctx = offscreen.getContext("2d");
		const columns = this.tileset.columns;
		const source = this.tileset.image;

		for (const name of layers) {
			const layer = this.layers[name];
			if (!layer) continue;

			for (let y = 0; y < height; y++) {
				const tileY = origin[1] + y;
				if (tileY < 0 || tileY >= layer.height) continue;

				const rowOffset = tileY * layer.width;
				const startX = Math.max(0, -origin[0]);
				const endX = Math.min(width, layer.width - origin[0]);

				for (let x = startX; x < endX; x++) {
					const tileId = layer.tiles[rowOffset + origin[0] + x];
					if (!tileId) continue;

					const localId = tileId - this.tileset.firstgid;

					ctx.drawImage(
						source,
						(localId % columns) * tileSize,
						Math.floor(localId / columns) * tileSize,
						tileSize,
						tileSize,
						x * tileSize,
						y * tileSize,
						tileSize,
						tileSize
					);
				}
			}
		}

		return offscreen.transferToImageBitmap();
	}

	/**
	 * Converts a tile layer into a binary collision mask.
	 * @param {object} region - Region containing tile data.
	 * @param {string} layerName - Tile layer name.
	 * @returns {Uint8Array} Binary collision mask.
	 */
	getTileMask(region, layerName = "blocks") {
		const tiles = region.layers?.[layerName] ?? [];
		return Uint8Array.from(tiles, tile => tile === 0 ? 0 : 1);
	}

	/**
	 * Returns entities overlapping a region.
	 * @param {object} region - Region dimensions.
	 * @param {object} entities - Entity collection.
	 * @param {object|null} bounds - Optional region bounds.
	 * @returns {object[]} Entities overlapping the region.
	 */
	getEntities(region, entities, bounds = null) {
		const area = bounds ?? {
			left: 0,
			top: 0,
			right: region.width,
			bottom: region.height
		};

		const result = [];

		for (const entity of Object.values(entities)) {
			if (entity.flags?.includes("global")) continue;
			if (!Number.isFinite(entity.x) || !Number.isFinite(entity.y)) {
				result.push(entity);
				continue;
			}

			const width = Number.isFinite(entity.w) ? entity.w : 0;
			const height = Number.isFinite(entity.h) ? entity.h : 0;
			const right = entity.x + width;
			const bottom = entity.y + height;

			if (
				right >= area.left &&
				entity.x <= area.right &&
				bottom >= area.top &&
				entity.y <= area.bottom
			) {
				result.push(entity);
			}
		}

		return result;
	}

	/**
	 * Retrieves a cached region.
	 * @param {string} cacheKey - Region cache identifier.
	 * @returns {object|null} Cached region or null.
	 */
	getRegion(cacheKey) {
		return this.cachedRegions[cacheKey] ?? null;
	}

	/**
	 * Builds collision rectangles directly from a tile layer.
	 * @param {object} region - Region containing tile data.
	 * @param {string} collisionLayer - Collision layer name.
	 * @returns {object[]} Merged collision rectangles.
	 */
	getCollisionRects(region, collisionLayer = "blocks") {
		const tiles = region.layers?.[collisionLayer];
		if (!tiles?.length || !region.width) return [];

		return buildRects(
			region.width,
			Math.ceil(tiles.length / region.width),
			index => tiles[index] !== 0
		);
	}

	/**
	 * Draws a region bitmap to the canvas.
	 * @param {CanvasRenderingContext2D} ctx - Canvas context.
	 * @param {object} region - Region containing the bitmap.
	 * @param {number} x - Destination X coordinate.
	 * @param {number} y - Destination Y coordinate.
	 * @param {number|null} width - Destination width.
	 * @param {number|null} height - Destination height.
	 * @param {boolean} isPixelated - Whether to disable smoothing.
	 */
	drawRegion(ctx, region, x = 0, y = 0, width = null, height = null, isPixelated = true) {
		if (!region.image) return;
		
        if (isPixelated) ctx.imageSmoothingEnabled = false;
		
		ctx.drawImage(region.image, x, y, width, height);
	}
}

/**
 * Converts a 2D solid grid into merged rectangles.
 * @param {number[][]} grid - Grid containing solid and empty cells.
 * @returns {object[]} Merged collision rectangles.
 */
export function gridToRects(grid) {
	const rows = grid.length;
	const cols = grid[0]?.length ?? 0;

	if (!rows || !cols) return [];

	return buildRects(cols, rows, index => {
		const y = Math.floor(index / cols);
		const x = index % cols;
		return grid[y][x] !== 0;
	});
}

/**
 * Merges adjacent solid cells into rectangles.
 * @param {number} cols - Grid column count.
 * @param {number} rows - Grid row count.
 * @param {Function} isSolid - Tests whether a flattened cell is solid.
 * @returns {object[]} Merged collision rectangles.
 */
function buildRects(cols, rows, isSolid) {
	const visited = new Uint8Array(cols * rows);
	const rects = [];

	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < cols; x++) {
			const index = y * cols + x;

			if (!isSolid(index) || visited[index]) continue;

			let x2 = x;
			while (x2 < cols) {
				const next = y * cols + x2;
				if (!isSolid(next) || visited[next]) break;
				x2++;
			}

			let h = 1;
			while (y + h < rows) {
				const rowOffset = (y + h) * cols;
				let canExtend = true;

				for (let xx = x; xx < x2; xx++) {
					const next = rowOffset + xx;

					if (!isSolid(next) || visited[next]) {
						canExtend = false;
						break;
					}
				}

				if (!canExtend) break;
				h++;
			}

			for (let yy = y; yy < y + h; yy++) {
				const rowOffset = yy * cols;
				for (let xx = x; xx < x2; xx++) visited[rowOffset + xx] = 1;
			}

			rects.push({x, y, w: x2 - x, h});
		}
	}

	return rects;
}
