import {AnimatedEntity} from "./entity.js";

export default class Spring extends AnimatedEntity {
    constructor(world, img, spriteData, data) {
        super(world, img, spriteData, data, "idle");
        this.lastBounceTimes = new WeakMap();
        this.attackHitbox = {
            x: data.x,
            y: data.y - 0.25,
            w: 1,
            h: 1.25,
            shape: "rect"
        };
    }

    prePlayerCollision(player) {
        // marking for future update. This should be swapped to be a windswept collision (large AABB => if would collide on next frame, then collide) instead of putting before other collisions. (For consistency with other entities)
        const now = performance.now();
        if (now - (this.lastBounceTimes.get(player) ?? -Infinity) < 100) return;
        if (!player.canBounce && player.charge < 1) return;
        if (player.vy <= 0.1) return;

        const landingY = this.data.y - 0.25;
        const nextY = player.y + player.vy;
        const nextLeft = player.x + player.vx + player.shrink;
        const nextRight = player.x + player.vx + player.w - player.shrink;
        const overlapsSpring = nextRight > this.data.x && nextLeft < this.data.x + 1;
        if (!overlapsSpring || player.y > landingY || nextY <= landingY) return;

        player.y = landingY;
        player.vy *= -1.5;
        player.canJump = true;
        player.canBounce = false;
        player.jumpedSinceGround = true;
        player.jumpPeakSoundPlayed = false;
        this.lastBounceTimes.set(player, now);
        this.currentAnimation = "boing";
        this.frame = 0;
        this.frameTimer = 0;
        this.world.ParticleManager.spawnAt(this.attackHitbox.x + this.attackHitbox.w / 2, this.attackHitbox.y+this.attackHitbox.h + 0.1, {
            count: 12,
            speed: 0.12,
            direction: -Math.PI / 2,
            spread: Math.PI / 3,
            colors: ["#42f56c", "#a0ff70"],
            life: 350,
            size: 1 / 16,
            accelX: 0.9,
            accelY: 0.9
        });
    }

    update() {
        this.advanceAnimation();
    }

    draw(ctx) {
        super.draw(ctx);
    }
}
