const MIN_AMBIENT = 0;
const MAX_RADIUS = 24;
const LIGHT_DEFAULTS = {
    "player": {"radius": 3, "intensity": 0.95},
    "battery": {"radius": 4, "intensity": 0.75},
    "spawn": {"radius": 1, "intensity": 0.75},
    "roboGoober": {"radius": 4, "intensity": 0.65},
    "rocktobot": {"radius": 4, "intensity": 0.7},
    "lava": {"radius": 5, "intensity": 0.75},
    "firefly": {"radius": 1, "intensity": 0.4},
    "chargePulse": {"radius": 1, "intensity": 1},
    "tntExplosion": {"radius": 7, "intensity": 1}
};

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

export default class Lighting {
    constructor(world) {
        this.world = world;
        this.enabled = false;
        this.signature = null;
        this.canvas = null;
        this.context = null;
        this.image = null;
        this.brightness = null;
        this.visited = null;
        this.distance = null;
        this.queue = null;
    }

    update() {
        const settings = this.world.levelData?.[this.world.level]?.lighting;
        const region = this.world.region;
        this.enabled = Boolean(settings && settings.enabled !== false && region?.layers?.blocks);
        if (!this.enabled) {
            this.signature = null;
            return;
        }

        const ambient = Math.max(MIN_AMBIENT, clamp(Number(settings.ambient ?? MIN_AMBIENT), 0, 1));
        const sources = this.getSources(settings);
        const signature = [
            this.world.level,
            region.width,
            region.height,
            ambient,
            ...sources.map(source =>
                `${source.kind}:${source.positionX.toFixed(3)}:${source.positionY.toFixed(3)}:${source.radius}:${source.intensity}`
            )
        ].join("|");
        if (signature === this.signature) return;

        this.signature = signature;
        this.rebuild(region, sources, ambient);
    }

    getSources(settings) {
        const sources = [];
        const configuredLights = settings.lights ?? {};
        const addSource = (kind, x, y, radiusBonus = 0) => {
            const defaults = LIGHT_DEFAULTS[kind];
            if (!defaults) return;
            const options = configuredLights[kind] ?? {};
            if (options.enabled === false) return;

            const radius = clamp(Math.ceil(Number(options.radius ?? defaults.radius)) + radiusBonus, 0, MAX_RADIUS);
            const intensity = clamp(Number(options.intensity ?? defaults.intensity), 0, 1);
            if (intensity === 0) return;

            const positionX = x + this.world.extensionPadding.left;
            const positionY = y + this.world.extensionPadding.top;
            sources.push({
                kind,
                x: Math.floor(positionX),
                y: Math.floor(positionY),
                positionX,
                positionY,
                radius,
                intensity
            });
        };

        Object.values(this.world.players).forEach(player => {
            addSource(
                "player",
                player.x + player.w / 2,
                player.y + player.h / 2,
                player.charge > 0 ? 1 : 0
            );
            player.chargePulses?.forEach(pulse => {
                addSource(
                    "chargePulse",
                    pulse.x + pulse.width / 2,
                    pulse.y + pulse.height / 2
                );
            });
        });

        Object.values(this.world.entities).forEach(entity => {
            if (!entity.lightType) return;
            if (entity.lightType === "tnt") {
                if (entity.exploded) {
                    addSource("tntExplosion", entity.data.x + 0.5, entity.data.y + 0.5);
                }
                return;
            }
            if (entity.lightType === "lava" && entity.attackHitbox) {
                const hitbox = entity.attackHitbox;
                addSource("lava", hitbox.x + hitbox.w / 2, hitbox.y + hitbox.h / 2);
                return;
            }

            const width = entity.w ?? (entity.width ? entity.width / 16 : 1);
            const height = entity.h ?? (entity.height ? entity.height / 16 : 1);
            addSource(entity.lightType, entity.x + width / 2, entity.y + height / 2);
        });

        return sources;
    }

    rebuild(region, sources, ambient) {
        const { width, height } = region;
        const size = width * height;
        if (!this.canvas || this.canvas.width !== width || this.canvas.height !== height) {
            this.canvas = new OffscreenCanvas(width, height);
            this.context = this.canvas.getContext("2d");
            this.image = this.context.createImageData(width, height);
            this.brightness = new Float32Array(size);
            this.visited = new Uint32Array(size);
            this.distance = new Uint8Array(size);
            this.queue = new Int32Array(size);
        }

        const { brightness, visited, distance, queue, image } = this;
        brightness.fill(0);
        visited.fill(0);
        const blocked = region.layers.blocks;
        let generation = 0;

        sources.forEach(source => {
            if (source.x < 0 || source.y < 0 || source.x >= width || source.y >= height) return;
            generation++;
            const start = source.y * width + source.x;
            let head = 0;
            let tail = 0;
            queue[tail++] = start;
            visited[start] = generation;
            distance[start] = 0;

            while (head < tail) {
                const index = queue[head++];
                const gridDistance = distance[index];
                const deltaX = index % width - source.x;
                const deltaY = Math.floor(index / width) - source.y;
                const fractionX = source.positionX - source.x;
                const fractionY = source.positionY - source.y;
                const horizontalOffset = deltaX === 0
                    ? Math.abs(fractionX - 0.5)
                    : deltaX > 0 ? 0.5 - fractionX : fractionX - 0.5;
                const verticalOffset = deltaY === 0
                    ? Math.abs(fractionY - 0.5)
                    : deltaY > 0 ? 0.5 - fractionY : fractionY - 0.5;
                const currentDistance = gridDistance + horizontalOffset + verticalOffset;
                const remaining = Math.max(0, 1 - currentDistance / (source.radius + 1));
                brightness[index] = Math.max(brightness[index], source.intensity * remaining * remaining);
                if (gridDistance >= source.radius || (index !== start && blocked[index] !== 0)) continue;

                const x = index % width;
                const nextDistance = gridDistance + 1;
                const visit = (nextIndex) => {
                    if (visited[nextIndex] === generation) return;
                    visited[nextIndex] = generation;
                    distance[nextIndex] = nextDistance;
                    queue[tail++] = nextIndex;
                };
                if (x > 0) visit(index - 1);
                if (x + 1 < width) visit(index + 1);
                if (index >= width) visit(index - width);
                if (index + width < size) visit(index + width);
            }
        });

        for (let index = 0; index < size; index++) {
            image.data[index * 4 + 3] = Math.round(255 * (1 - Math.max(ambient, brightness[index])));
        }
        this.context.putImageData(image, 0, 0);
    }

    draw(ctx, x, y, tileSize) {
        if (!this.enabled || !this.canvas) return;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.canvas, x, y, this.canvas.width * tileSize, this.canvas.height * tileSize);
        ctx.restore();
    }
}
