
import { AnimatedEntity } from "./entity.js";

/**
 * Patrol enemy that detects players along its path and attacks after computing.
 */
export default class RoboGoober extends AnimatedEntity {
	constructor(world, img, spriteData, data) {
		super(world, img, spriteData, data, "walk");

		this.lightType = "roboGoober";
		this.data = data;
		this.path = data.path;
		this.patrolSpeed = data.speed ?? 0.02;
		this.attackSpeed = data.attackSpeed ?? 0.1;
		this.speed = this.patrolSpeed;
		this.nextPoint = 1;
		this.lastDir = 1;
		this.attackDir = 1;
		this.attackedPlayer = null;
		this.attackLoops = 0;
		this.state = data.state || 0;
		this.attackHitbox = {
			x: this.x + 0.4,
			y: this.y + 0.4,
			w: 0.2,
			h: 0.2
		};
		this.rot = 0;
	}

	getPulseHitbox() {
		const spriteWidth = this.width / 16;
		const spriteHeight = this.height / 16;
		const radians = this.rot * Math.PI / 180;
		const width = Math.abs(spriteWidth * Math.cos(radians)) + Math.abs(spriteHeight * Math.sin(radians));
		const height = Math.abs(spriteWidth * Math.sin(radians)) + Math.abs(spriteHeight * Math.cos(radians));

		return {
			x: this.x + (spriteWidth - width) / 2,
			y: this.y + (spriteHeight - height) / 2,
			w: width,
			h: height
		};
	}

	toggleFromPulse() {
		this.state = 1 - this.state;

		if (this.world.buttonState % 2 === this.state) {
			this.setAnimation("off");
		} else if (this.currentAnimation === "off") {
			this.setAnimation("walk");
			this.speed = this.patrolSpeed;
		}
	}

	update() {
		if (this.world.levelTransition.active) return;

		const buttonState = this.world.buttonState % 2 === this.state;

		if (buttonState) {
			this.setAnimation("off");
			return;
		}

		if (this.currentAnimation === "off") {
			this.setAnimation("walk");
			this.speed = this.patrolSpeed;
		}

		const anim = this.getCurrentAnimation();
		this.advanceAnimation();

		if (this.currentAnimation === "compute" && this.frame < anim.frames - 1) {
			this.speed = 0;
		}

		if (this.currentAnimation === "compute" && this.frame === anim.frames - 1) {
			this.setAnimation("attack");
			this.frame = 1;
			this.speed = this.attackSpeed;
			this.attackLoops = 0;
		}

		if (this.currentAnimation === "attack" && this.frame === 0 && this.attackLoops > 10) {
			this.setAnimation("walk");
			this.speed = this.patrolSpeed;
			this.attackLoops = 0;
		}

		if (this.currentAnimation === "attack" && this.frame === anim.frames - 1) {
			this.attackLoops++;
			this.frame = 0;
		}

		const target = this.path[this.nextPoint];
		const dx = target.x - this.x;
		const dy = target.y - this.y;
		const dist = Math.sqrt(dx * dx + dy * dy);

		if (dist < this.speed) {
			this.x = target.x;
			this.y = target.y;
			this.nextPoint = (this.nextPoint + 1) % this.path.length;
		} else if (dist !== 0) {
			this.x += (dx / dist) * this.speed;
			this.y += (dy / dist) * this.speed;
		}

		if (dx > 0) this.lastDir = 1;
		else if (dx < 0) this.lastDir = -1;

		if (target.rot !== undefined) {
			this.rot = target.rot;
		} else {
			const prevPoint = this.path[(this.nextPoint - 1 + this.path.length) % this.path.length];

			if (prevPoint.rot !== undefined) {
				this.rot = prevPoint.rot;

				if (Math.abs(this.rot % 180) === 90) {
					this.lastDir = dy > 0 ? -1 : 1;
				}
			} else {
				this.rot = 0;
			}
		}

		this.collide();
	}

	draw(ctx) {
		const anim = this.getCurrentAnimation();
		const frameX = this.width * this.frame;
		const frameY = this.height * anim.row;
		const w = this.width / 16;
		const h = this.height / 16;

		ctx.save();
		ctx.translate(this.x + w / 2, this.y + h / 2);
		ctx.rotate(this.rot * Math.PI / 180);

		if (this.lastDir === -1) ctx.scale(-1, 1);

		ctx.drawImage(this.img, frameX, frameY, this.width, this.height, -w / 2, -h / 2, w, h);
		ctx.restore();
	}

	collide() {
		if (this.currentAnimation === "compute") return;

		this.attackHitbox = {
			x: this.x + 0.4,
			y: this.y + 0.4,
			w: 0.2,
			h: 0.2
		};

		Object.values(this.world.players).forEach(player => {
			const playerHitbox = player.getHitbox();

			player.checkCollision(this.attackHitbox, {
				buffer: 0.4,
				resetPhones: true,
				resetCharge: false,
				sprite: this
			});

			if (rectTouchesPath(playerHitbox.x, playerHitbox.y, playerHitbox.w, playerHitbox.h, this.path)) {
				if (this.currentAnimation !== "compute" && this.currentAnimation !== "attack") {
					this.setAnimation("compute");
					window.soundMan.play("compute", 0.5);
				}
			}
		});

		const buttons = Object.values(this.world.entities).filter(entity => entity.type === "button");

		buttons.forEach(button => {
			const hitbox = button.attackHitbox;

			if (
				this.attackHitbox.x < hitbox.x + hitbox.w &&
				this.attackHitbox.x + this.attackHitbox.w > hitbox.x &&
				this.attackHitbox.y < hitbox.y + hitbox.h &&
				this.attackHitbox.y + this.attackHitbox.h > hitbox.y &&
				button.state === this.world.buttonState % 2
			) {
				this.world.buttonState++;
				window.soundMan.play("button", 0.5);
			}
		});
	}
}

/**
 * Checks whether a rectangle intersects any segment of a path.
 * @param {number} rectX - Rectangle X coordinate.
 * @param {number} rectY - Rectangle Y coordinate.
 * @param {number} rectW - Rectangle width.
 * @param {number} rectH - Rectangle height.
 * @param {Array<{x: number, y: number}>} path - Path points.
 * @returns {boolean} Whether the rectangle touches the path.
 */
function rectTouchesPath(rectX, rectY, rectW, rectH, path) {
	const left = rectX;
	const right = rectX + rectW;
	const top = rectY;
	const bottom = rectY + rectH;

	const pointInRect = (x, y) => x >= left && x <= right && y >= top && y <= bottom;

	const lineIntersectsLine = (x1, y1, x2, y2, x3, y3, x4, y4) => {
		const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
		if (denom === 0) return false;

		const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
		const ub = ((x2 - x1) * (y1 - y3) - (x1 - x3) * (y1 - y3)) / denom;

		return ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1;
	};

	const edges = [
		[left, top, right, top],
		[right, top, right, bottom],
		[right, bottom, left, bottom],
		[left, bottom, left, top]
	];

	for (let i = 0; i < path.length - 1; i++) {
		const x1 = path[i].x + 0.5;
		const y1 = path[i].y + 0.5;
		const x2 = path[i + 1].x + 0.5;
		const y2 = path[i + 1].y + 0.5;

		if (pointInRect(x1, y1) || pointInRect(x2, y2)) return true;

		for (const edge of edges) {
			if (lineIntersectsLine(x1, y1, x2, y2, ...edge)) return true;
		}
	}

	return false;
}
