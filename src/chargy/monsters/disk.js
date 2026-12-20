import { AnimatedEntity } from "./entity.js";

export default class Disk extends AnimatedEntity {
	constructor(world, img, spriteData, data = {}) {
		super(world, img, spriteData, data, "idle");

		this.type = "disk";
		this.width = 16;
		this.height = 16;
		this.speed = 0.3;
		this.direction = data.direction || "right";
		this.attackHitbox = {x: this.x, y: this.y, width: 0.5, height: 0.5};
		this.creationSource = data.creationSource || "unknown";
		this.charge = data.charge ?? 0;
		this.pathMode = "initial";
		this.targetPlayer = null;

		this.charging = false;
		this.chargeTarget = null;
		this.chargeParticles = [];
		this.chargeColor = "#00FFFF";
		this.chargeParticleSettings = {
			count: 20,
			color: "#00FFFF",
			sizeMin: 0.05,
			sizeMax: 0.15,
			speedMin: 0.02,
			speedMax: 0.05,
			speedHomeMax: 0.1,
			targetRadius: 0.1,
			homingStrength: 0.03
		};
		this.chargeCallback = () => {};
	}

	/**
	 * Returns the player this disk should be passed to.
	 */
	getTargetPlayer() {
		const players = Object.values(this.world.players);
		if (this.creationSource === "unknown") return players[0] || null;
        // if player count is 1, return that player
        if (players.length === 1) return this.creationSource;
		return players.find(player => player !== this.creationSource) || null;
	}

	/**
	 * Returns the disk center for incoming charge particles.
	 */
	getChargeTarget() {
		return {x: this.x + 0.5, y: this.y + 0.5};
	}

	/**
	 * Spawns a charge particle at the disk center.
	 */
	spawnChargeParticles() {
		if (this.chargeParticles.length >= this.chargeParticleSettings.count) return;

		const angle = Math.random() * Math.PI * 2;
		const settings = this.chargeParticleSettings;
		const speed = settings.speedMin + Math.random() * (settings.speedMax - settings.speedMin);
		const size = settings.sizeMin + Math.random() * (settings.sizeMax - settings.sizeMin);

		this.chargeParticles.push({
			x: this.x + 0.5,
			y: this.y + 0.5,
			vx: Math.cos(angle) * speed,
			vy: Math.sin(angle) * speed,
			size,
			lifetime: 0
		});
	}

	/**
	 * Updates particles travelling toward the current charge target.
	 */
	updateChargeParticles() {
		if (this.charge > 0 && this.charging && this.chargeTarget) {
			this.spawnChargeParticles();
			this.spawnChargeParticles();
			this.spawnChargeParticles();
		}

		if (!this.chargeTarget || typeof this.chargeTarget.getChargeTarget !== "function") {
			this.chargeParticles = [];
			return;
		}

		const target = this.chargeTarget.getChargeTarget();
		const settings = this.chargeParticleSettings;

		this.chargeParticles.forEach(p => {
			const dx = target.x - p.x;
			const dy = target.y - p.y;
			const dist = Math.hypot(dx, dy);

			if (dist > 0) {
				p.vx += (dx / dist) * settings.homingStrength;
				p.vy += (dy / dist) * settings.homingStrength;

				const speed = Math.hypot(p.vx, p.vy);
				const maxSpeed = settings.speedHomeMax * 2;

				if (speed > maxSpeed) {
					p.vx = (p.vx / speed) * maxSpeed;
					p.vy = (p.vy / speed) * maxSpeed;
				}
			}

			p.x += p.vx;
			p.y += p.vy;
			p.lifetime += 1 / 60;
		});

		this.chargeParticles = this.chargeParticles.filter(p => {
			const dist = Math.hypot(target.x - p.x, target.y - p.y);

			if (dist < settings.targetRadius * (p.lifetime + 1)) {
				const amount = 1 / settings.count;
				this.chargeCallback(this.charge, amount);
				this.charge = Math.max(0, this.charge - amount);
				return false;
			}

			return true;
		});
	}

	/**
	 * Draws the disk's active charge particles.
	 * @param {CanvasRenderingContext2D} ctx
	 */
	drawChargeParticles(ctx) {
		this.chargeParticles.forEach(p => {
			ctx.fillStyle = this.chargeColor;
			ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
		});
	}

	checkTile(x, y) {
		return this.world.tilemap.checkTile(x, y);
	}

	update() {
		this.collide();
		if (!this.path && this.pathMode === "initial") this.initialPath();
		if (this.pathMode === "seek" && !this.path) this.seekPath();

		this.followPath();
		this.updateChargeParticles();
		this.updateAnimation();
		this.advanceAnimation(true);

		if (window.soundMan && this.creationSource !== "unknown") {
			if (this.pathMode === "initial") {
				window.soundMan.play("disk-spin", 0.2, 0.5, 0.2);
			}
			if (this.pathMode === "seek") {
				window.soundMan.play("disk-recoil", 0.5, 0.5);
			}
			this.soundPlaying = true;
		}
	}

	updateAnimation() {
		if (this.creationSource === "unknown") {
			if (this.charge === 0) this.setAnimation("idle", true);
			if (this.charge === 1) this.setAnimation("charged", true);
			if (this.charge === 2) this.setAnimation("shield", true);
		}

		if (this.creationSource !== "unknown") {
			if (this.charge === 0) this.setAnimation("spin", false);
			if (this.charge === 1) this.setAnimation("chargedSpin", false);
			if (this.charge === 2) this.setAnimation("shieldSpin", false);
		}
	}

	collide() {
		this.attackHitbox = {x: this.x - 0.2, y: this.y - 0.3, w: 1.4, h: 1.4};

		Object.values(this.world.players).forEach(player => {
			if (this.pathMode === "seek") {
				if (player !== this.targetPlayer) return;
				if (!player.checkCollision(this.attackHitbox, {death: false})) return;

				player.charge = Math.max(player.charge, this.charge);
				player.hasDisk = true;
				this.onDeath();
			}

			if (this.pathMode === "initial") {
				if (player === this.creationSource) return;

				if (player.checkCollision(this.attackHitbox, {death: false, buffer: 0.1})) {
					player.charge = Math.max(player.charge, this.charge);
					player.hasDisk = true;
					this.onDeath();
				}

				return;
			}
		});
	}

	draw(ctx) {
		this.drawChargeParticles(ctx);

		const anim = this.getCurrentAnimation();

		ctx.drawImage(
			this.img,
			this.frame * this.spriteData.w,
			anim.row * this.spriteData.h,
			this.spriteData.w,
			this.spriteData.h,
			this.x + 0.1,
			this.y + 0.1,
			this.width / 16 - 0.2,
			this.height / 16 - 0.2
		);
	}

	initialPath() {
		const path = [];
		const blocks = this.world.tilemap.layers.blocks;
		const centerX = this.x + 0.5;
		const centerY = this.y + 0.5;

		for (let distance = 1; distance < 100; distance++) {
			let checkX = centerX;
			let checkY = centerY;

			if (this.direction === "right") checkX += distance;
			if (this.direction === "left") checkX -= distance;
			if (this.direction === "up") checkY -= distance;
			if (this.direction === "down") checkY += distance;

			const tileX = Math.floor(checkX);
			const tileY = Math.floor(checkY);

			if (
				tileX < 0 || tileX >= blocks.width ||
				tileY < 0 || tileY >= blocks.height ||
				this.world.isLevelTileBlocked(checkX, checkY)
			) break;

			path.push({x: checkX - 0.5, y: checkY - 0.5});
		}

		this.path = path;
		this.nextPoint = 0;
	}

	followPath() {
		if (this.creationSource === "unknown") return;

		const target = this.path?.[this.nextPoint];

		if (!target) {
			this.pathMode = "seek";
			this.path = null;
			this.nextPoint = 0;
			return;
		}

		const dx = target.x - this.x;
		const dy = target.y - this.y;
		const dist = Math.hypot(dx, dy);

		if (dist <= this.speed) {
			this.x = target.x;
			this.y = target.y;
			this.nextPoint++;

			if (this.nextPoint >= this.path.length || this.path.length === 0) {
				if (window.soundMan) {
					window.soundMan.stop("disk-spin");
					window.soundMan.play("disk-hit", 0.5, 0.5);
				}

				this.pathMode = "seek";
				this.path = null;
				this.nextPoint = 0;
				return;
			}
		} else {
			this.x += (dx / dist) * this.speed;
			this.y += (dy / dist) * this.speed;
		}
	}

	seekPath() {
		this.targetPlayer = this.getTargetPlayer();
		if (!this.targetPlayer) return;

		const startX = Math.floor(this.x + 0.5);
		const startY = Math.floor(this.y + 0.5);
		const visited = new Set();
		const queue = [{x: startX, y: startY, path: []}];

		while (queue.length > 0) {
			const current = queue.shift();
			const key = `${current.x},${current.y}`;

			if (visited.has(key)) continue;
			visited.add(key);

			if (
				Math.floor(this.targetPlayer.x + 0.5) === current.x &&
				Math.floor(this.targetPlayer.y + 0.5) === current.y
			) {
				this.path = current.path;
				this.nextPoint = 0;
				return;
			}

			const neighbors = [
				{x: current.x + 1, y: current.y},
				{x: current.x - 1, y: current.y},
				{x: current.x, y: current.y + 1},
				{x: current.x, y: current.y - 1}
			];

			for (const neighbor of neighbors) {
				const tileX = neighbor.x;
				const tileY = neighbor.y;

				if (
					tileX < 0 || tileX >= this.world.tilemap.layers.blocks.width ||
					tileY < 0 || tileY >= this.world.tilemap.layers.blocks.height ||
					this.world.isLevelTileBlocked(tileX, tileY)
				) continue;

				queue.push({
					x: tileX,
					y: tileY,
					path: [...current.path, {x: tileX, y: tileY}]
				});
			}
		}

		this.path = null;
		this.nextPoint = 0;
	}
}