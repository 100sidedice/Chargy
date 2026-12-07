export default class TNT {
    constructor(world, img, spriteData, data) {
        this.world = world;
        this.img = img;
        this.spriteData = spriteData;
        this.data = data;
        this.lightType = "tnt";
        this.currentAnimation = "idle";
        this.frame = 0;
        this.frameTimer = 0;
        this.exploded = false;
        this.removed = false;
        this.hitboxes = [{
            x: data.x,
            y: data.y,
            w: 1,
            h: 1
        }];
    }

    getPulseHitbox() {
        return { x: this.data.x, y: this.data.y, w: 1, h: 1 };
    }

    onChargePulseHit() {
        if (this.currentAnimation !== "idle") return;
        this.currentAnimation = "explode";
        this.frame = 0;
        this.frameTimer = 0;
    }

    update() {
        if (this.removed) return;

        const animation = this.spriteData.animations[this.currentAnimation];
        this.frameTimer++;
        if (this.frameTimer < animation.frameRate) return;

        this.frameTimer = 0;
        this.frame = (this.frame + 1) % animation.frames;

        if (this.currentAnimation === "idle") return;
        if (this.frame === 5 && !this.exploded) {
            this.explode();
        }
        if (this.frame === 0) {
            this.removed = true;
            this.world.ParticleManager.spawnAt(this.data.x + 0.5, this.data.y + 0.5, {
                count: 20,
                speed: 0.12,
                life: 500,
                size: 1 / 16,
                colors: ["#ff5100", "#ff9900", "#ffd900"],
                accelX: 0.9,
                accelY: 0.9
            });
            this.onDeath?.();
        }
    }

    explode() {
        this.exploded = true;
        this.hitboxes = [];
        this.clearBlockDecor();
        this.world.updateCollisions();
    }

    clearBlockDecor() {
        const layer = this.world.tilemap.layers.blockDecor;
        if (!layer) throw new Error("Cannot explode TNT: blockDecor tile layer is missing");

        const mapX = Math.floor(this.world.region.origin[0] + this.world.extensionPadding.left + this.data.x);
        const mapY = Math.floor(this.world.region.origin[1] + this.world.extensionPadding.top + this.data.y);
        for (let y = mapY - 1; y <= mapY + 1; y++) {
            for (let x = mapX - 1; x <= mapX + 1; x++) {
                if (x < 0 || y < 0 || x >= layer.width || y >= layer.height) continue;
                layer.tiles[y * layer.width + x] = 0;
            }
        }

        const refreshOverlay = (region) => this.world.tilemap.pushRegion(
            region.origin,
            [region.width, region.height],
            region.tileSize,
            ["blocks", "blockDecor"],
            false,
            true
        );
        this.world.overlayRegion = refreshOverlay(this.world.overlayRegion);
        this.world.extensionRegions.forEach(extension => {
            extension.overlayRegion = refreshOverlay(extension.overlayRegion);
        });
    }

    draw(ctx) {
        const animation = this.spriteData.animations[this.currentAnimation];
        ctx.drawImage(
            this.img,
            this.frame * this.spriteData.w,
            animation.row * this.spriteData.h,
            this.spriteData.w,
            this.spriteData.h,
            this.data.x,
            this.data.y,
            1,
            1
        );
    }
}
