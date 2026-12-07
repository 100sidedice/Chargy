export default class Spring {
    constructor(world, img, spriteData, data) {
        this.world = world;
        this.img = img;
        this.spriteData = spriteData;
        this.data = data;
        this.currentAnimation = "idle";
        this.frame = 0;
        this.frameTimer = 0;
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
        const animation = this.spriteData.animations[this.currentAnimation];
        this.frameTimer++;
        if (this.frameTimer >= animation.frameRate) {
            this.frameTimer = 0;
            this.frame++;
            if (this.frame >= animation.frames) {
                this.currentAnimation = "idle";
                this.frame = 0;
            }
        }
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
