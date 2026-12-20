
import { AnimatedEntity } from "./entity.js";

/**
 * Brunk enemy with attack, death, and temporary platform states.
 */
export default class Brunk extends AnimatedEntity {
	constructor(world, img, spriteData, data) {
		super(world, img, spriteData, data, "idle");

		this.dir = data.dir;
		this.attackedPlayer = null;

		this.hitboxes = [{x: this.x + (this.dir === -1 ? 0 : 1), y: this.y, w: 1, h: 2}];
		this.attackHitbox = {
			x: this.x + (this.dir === -1 ? 1 : 0),
			y: this.y + 0.9,
			w: 1,
			h: 1.1
		};

		this.onDeath = () => {};
		this.isPlatform = false;
		this.pulseLoweredTimer = 0;
	}

	getPulseHitbox() {
		return {x: this.x, y: this.y, w: 2, h: 2};
	}

	onChargePulseHit() {
		if (this.currentAnimation === "death") return;

		this.setAnimation("idle");
		this.attackedPlayer = null;
		this.isPlatform = false;
		this.hitboxes = this.hitboxes.slice(0, 1);
		this.pulseLoweredTimer = 30;
		this.world.updateCollisions();
	}

	update() {
		const anim = this.getCurrentAnimation();
		this.advanceAnimation();

		if (this.currentAnimation === "attack" && this.frame === 0) {
			this.frame = anim.frames - 1;
		}

		if (this.currentAnimation === "attack" && this.attackedPlayer && this.frame === anim.frames - 1) {
			this.setAnimation("idle");
			this.world.resetPlayer(this.attackedPlayer);
			this.attackedPlayer = null;
		}

		if (this.currentAnimation === "attack" && this.frame === anim.frames - 1 && !this.isPlatform) {
			this.isPlatform = true;

			const platformHitbox = {
				x: this.x + (this.dir === -1 ? 1 : 0),
				y: this.y + 1,
				w: 1,
				h: 1
			};

			this.hitboxes.push(platformHitbox);
			this.world.updateCollisions();
		}

		if (this.currentAnimation === "death" && this.frame === anim.frames - 1) {
			this.hitboxes = [];
			this.world.updateCollisions();
			this.onDeath();
			return;
		}

		if (this.pulseLoweredTimer > 0) {
			this.pulseLoweredTimer--;
			return;
		}

		this.collide();
	}

	draw(ctx) {
		const anim = this.getCurrentAnimation();
		const frameX = this.width * this.frame;
		const frameY = this.height * anim.row;

		if (this.dir === -1) {
			ctx.save();
			ctx.scale(-1, 1);
			ctx.drawImage(this.img, frameX + 0.5, frameY + 0.5, this.width - 1, this.height - 1, -this.x - 2, this.y, 2, 2);
			ctx.restore();
		} else {
			ctx.drawImage(this.img, frameX + 0.5, frameY + 0.5, this.width - 1, this.height - 1, this.x, this.y, 2, 2);
		}
	}

	collide() {
		if (this.currentAnimation === "death") return;

		Object.values(this.world.players).forEach(player => {
			const playerHitbox = player.getHitbox();
			const hitbox = this.attackHitbox;

			if (
				playerHitbox.x >= hitbox.x + hitbox.w ||
				playerHitbox.x + playerHitbox.w <= hitbox.x ||
				playerHitbox.y >= hitbox.y + hitbox.h ||
				playerHitbox.y + playerHitbox.h <= hitbox.y
			) return;

			if (this.currentAnimation === "death") return;

			if (this.frame === 0) this.frame = 1;
			this.setAnimation("attack", false);

			if (this.frame === 1 && !this.isPlatform) window.soundMan.play("brunkLift", 0.5);

			if (this.frame === this.animations.attack.frames - 2) {
				this.world.animMan.shakeCamera().then(() => {
					this.attackedPlayer = player;
				});
			}

			if (this.frame === this.animations.attack.frames - 1 && (player.charge || 0) >= 1) {
				this.setAnimation("death");
				this.frame = 1;
				window.soundMan.play("brunkKill", 0.5);
			}
		});
	}
}
