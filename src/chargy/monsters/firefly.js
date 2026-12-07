export default class Firefly {
    constructor(data) {
        this.lightType = "firefly";
        this.baseX = data.x;
        this.baseY = data.y;
        this.x = data.x;
        this.y = data.y;
        this.phase = (data.x * 12.9898 + data.y * 78.233) % (Math.PI * 2);
    }

    update() {
        this.phase += 0.035;
        this.x = this.baseX + Math.cos(this.phase) * 0.15;
        this.y = this.baseY + Math.sin(this.phase * 0.8) * 0.15;
    }

    draw(ctx) {
        const alpha = 0.55 + (Math.sin(this.phase * 1.4) + 1) * 0.2;
        ctx.fillStyle = `rgba(225, 255, 145, ${alpha})`;
        ctx.fillRect(this.x + 0.44, this.y + 0.44, 0.12, 0.12);
    }
}

export function generateFireflySpawns(world, density) {
    if (!Number.isFinite(density) || density < 0 || density > 1) {
        throw new RangeError("Firefly density must be between 0 and 1");
    }

    const { width, height, layers } = world.region;
    const background = layers.bg;
    const blocks = layers.blocks;
    const candidates = [];
    const isWithinLevelBounds = (x, y) => (
        (x >= 0 && x < world.viewSize.width && y >= 0 && y < world.viewSize.height) ||
        world.extensionRegions.some(extension =>
            x >= extension.x &&
            x < extension.x + extension.region.width &&
            y >= extension.y &&
            y < extension.y + extension.region.height
        )
    );

    for (let mapY = 0; mapY < height; mapY++) {
        for (let mapX = 0; mapX < width; mapX++) {
            const x = mapX - world.extensionPadding.left;
            const y = mapY - world.extensionPadding.top;
            const index = mapY * width + mapX;
            if (isWithinLevelBounds(x, y) && background[index] !== 0 && blocks[index] === 0) {
                candidates.push({ x, y });
            }
        }
    }

    const fireflyCount = Math.round(candidates.length * density);
    for (let index = candidates.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [candidates[index], candidates[swapIndex]] = [candidates[swapIndex], candidates[index]];
    }
    return candidates.slice(0, fireflyCount);
}
