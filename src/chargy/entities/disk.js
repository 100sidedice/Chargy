import { AnimatedEntity } from "./entity.js";
import SimpleShapes from "../../canvas/simpleShapes.js";

export default class Disk extends AnimatedEntity {
	constructor(world, img, spriteData, data = {}) {
		super(world, img, spriteData, data, "idle");

		this.type = "disk";
		this.width = 16;
		this.height = 16;
		this.speed = 0.2;
		this.direction = data.direction || "right";
		this.attackHitbox = {x: this.x, y: this.y, w: 0.5, h: 0.5};
		this.creationSource = data.creationSource || "unknown";
		this.charge = data.charge ?? 0;
		this.pathMode = "initial";
		this.targetPlayer = null;
		this.markedEntity = null;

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
		if (this.pathMode == "stopped"){
			if (this.charge === 0) this.setAnimation("idle", true);
			if (this.charge === 1) this.setAnimation("charged", true);
			if (this.charge === 2) this.setAnimation("shield", true);
		}
	}

	collide() {
		this.attackHitbox = {x: this.x+0.25, y: this.y+0.25, w: 0.5, h: 0.5};

		Object.values(this.world.players).forEach(player => {
			if (this.pathMode === "collected") return;
			if (this.pathMode === "seek" && player !== this.targetPlayer) return;
			if (this.pathMode === "initial" && player === this.creationSource) return;
			if (!player.checkCollision(this.attackHitbox, {death: false})) return;
			player.charge = Math.max(player.charge, this.charge);
			player.hasDisk = true;
			this.pathMode = "collected";
			this.onDeath();
		});
		// Entity collision - a charged disk kills what it touches
		const killableEntities = ["GrassGoober", "RoboGoober", "Brunk", "Rocktobot", "Spring", "Firefly"];
		Object.values(this.world.entities).forEach(entity => {
			if (this.charge < 1) return;
			if (!killableEntities.includes(entity.constructor.name)) return;
			if (entity.currentAnimation === "death") return;

			const entityHitbox = {x: entity.x+0.25, y: entity.y+0.25, w: entity.width / 16 - 0.5, h: entity.height / 16 - 0.5};
			if (this.attackHitbox.x < entityHitbox.x + entityHitbox.w &&
				this.attackHitbox.x + this.attackHitbox.w > entityHitbox.x &&
				this.attackHitbox.y < entityHitbox.y + entityHitbox.h &&
				this.attackHitbox.y + this.attackHitbox.h > entityHitbox.y) {
				window.soundMan.play("disk-hit", 1);
				if (entity.type === "brunk") {
					if (entity.isPlatform) {
						entity.kill();
						entity.onDeath?.();
						this.world.ParticleManager.spawnAt(entity.x + entity.width / 32, entity.y + entity.height / 32, {
							speed: 0.1,
							colors: [["#41c9ff", "#ff0000"][this.charge - 1] || "#41c9ff"],
							lifetime: 0.5
						});
						this.charge = 0;
					}
				}
				else {
					entity.onDeath?.()
					this.world.ParticleManager.spawnAt(entity.x + entity.width / 32, entity.y + entity.height / 32, {
						speed: 0.1,
						colors: [["#41c9ff", "#ff0000"][this.charge - 1] || "#41c9ff"],
						lifetime: 0.5
					});
					this.charge = 0;
				};

			}
		});
	}

	initialPath() {
		if (this.creationSource === "unknown") return;
		if (this.pathMode !== "initial") return;
		if (this.path) return;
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
				this.world.isLevelTileBlocked(checkX, checkY) ||
				this.isBrunkBlocked(tileX, tileY)
			) break;
			const prevX = tileX - Math.sign(checkX - centerX);
			const prevY = tileY - Math.sign(checkY - centerY);
			if (this.isOnewayBlocked(prevX, prevY, tileX, tileY)) break;

			path.push({x: checkX - 0.5, y: checkY - 0.5});
		}

		this.path = path;
		this.nextPoint = 0;
	}

	followPath() {
		if (this.creationSource === "unknown") return;
		if (this.pathMode === "stopped") return;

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

		const t = dist > this.speed ? this.speed / dist : 1;
		const fromX = Math.floor(this.x + 0.5);
		const fromY = Math.floor(this.y + 0.5);
		const toX = Math.floor(this.x + dx * t + 0.5);
		const toY = Math.floor(this.y + dy * t + 0.5);
		const entersBrunk = (toX !== fromX || toY !== fromY) && this.isBrunkBlocked(toX, toY);

		if (entersBrunk || this.isOnewayBlocked(fromX, fromY, toX, toY)) {
			this.pathMode = "seek";
			this.path = null;
			this.nextPoint = 0;
			return;
		}

		if (dist <= this.speed) {
			this.x = target.x;
			this.y = target.y;
			this.nextPoint++;

			if (this.nextPoint >= this.path.length) {
				window.soundMan?.stop("disk-spin");
				window.soundMan?.play("disk-hit", 0.5, 0.5);
				this.pathMode = "seek";
				this.path = null;
				this.nextPoint = 0;
			}
		} else {
			this.x += (dx / dist) * this.speed;
			this.y += (dy / dist) * this.speed;
		}
	}

	mark(entity) {
		if (this.pathMode !== "initial" && this.pathMode !== "seek") return;
		this.markedEntity = entity;
		window.soundMan.play("compute", 0.5);
		this.speed = 0;
		setTimeout(() => {
			this.speed = 0.3;
		}, 500);
	
		// If already returning, reroute now
		this.pathMode = "seek";
		this.path = null;
		this.targetPlayer = null;
	}

	findPath(target, allowBlockedGoal = false) {
		const startX = Math.floor(this.x + 0.5);
		const startY = Math.floor(this.y + 0.5);
		const goalX = Math.floor(target.x + 0.5);
		const goalY = Math.floor(target.y + 0.5);
		const blocks = this.world.tilemap.layers.blocks;
		const oneways = this.getOnewayBlocks();

		const visited = new Set([`${startX},${startY}`]);
		const queue = [{x: startX, y: startY, path: [{x: startX, y: startY}]}];

		for (const current of queue) {
			if (current.x === goalX && current.y === goalY) return current.path;

			for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
				const x = current.x + dx;
				const y = current.y + dy;
				const key = `${x},${y}`;
				// Glass and the like may sit on a solid tile
				const openGoal = allowBlockedGoal && x === goalX && y === goalY;

				if (
					visited.has(key) ||
					x < 0 || x >= blocks.width || y < 0 || y >= blocks.height ||
					(!openGoal && (this.world.isLevelTileBlocked(x, y) || this.isBrunkBlocked(x, y))) ||
					this.isOnewayBlocked(current.x, current.y, x, y, oneways)
				) continue;

				visited.add(key);
				queue.push({x, y, path: [...current.path, {x, y}]});
			}
		}

		return null;
	}

	seekPath() {
		const mark = this.markedEntity;
		if (mark) {
			const alive = Object.values(this.world.entities).includes(mark) && mark.currentAnimation !== "death";
			const path = alive ? this.findPath(mark, true) : null;

			if (path?.length > 1) {
				this.path = path;
				this.nextPoint = 0;
				this.targetPlayer = null;
				return;
			}

			// Arrived, unreachable or gone, so head back
			if (path) mark.onDiskHit?.(this);
			this.markedEntity = null;
		}

		this.targetPlayer = this.getTargetPlayer();
		if (!this.targetPlayer) return;

		const path = this.findPath(this.targetPlayer);
		if (path) {
			this.path = path;
			this.nextPoint = 0;
			return;
		}

		this.path = null;
		this.nextPoint = 0;
		this.targetPlayer = null;
		setTimeout(() => {
			this.pathMode = "stopped";
			window.soundMan?.stop("disk-spin");
		}, 500);
	}

	setCharge(amount, color){
        if (this.charge < amount - 1) return;
        if (this.charge < amount) {
            this.world.ParticleManager.spawnAt(this.x+0.5, this.y+0.5, {"speed": 0.1, "colors": [color]});
            window.soundMan.play("battery", 1);
            this.charge = amount;
        }
    }

	draw(ctx) {
		this.drawChargeParticles(ctx);
		// if we have a marked entity, draw the path
		if (this.speed === 0 && this.path) {
			SimpleShapes.path(ctx, this.x,this.y,this.path,this.nextPoint,"red");
		}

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

	logSearch(startX, startY, visited) {
		const [w, h] = this.world.levelData[this.world.level].size;
		const oneways = this.getOnewayBlocks();
		const tx = Math.floor(this.targetPlayer.x + 0.5);
		const ty = Math.floor(this.targetPlayer.y + 0.5);

		const rows = Array.from({ length: h }, (_, y) =>
			Array.from({ length: w }, (_, x) => {
				if (x === startX && y === startY) return "S";
				if (x === tx && y === ty) return "T";
				if (oneways.has(`${x},${y}`)) return "O";
				if (this.world.isLevelTileBlocked(x, y)) return "#";
				return visited.has(`${x},${y}`) ? "*" : ".";
			}).join(" ")
		);

		console.log(`Disk search: ${startX},${startY} -> ${tx},${ty}, found: ${visited.has(`${tx},${ty}`)}\n${rows.join("\n")}`);
	}

	/** Map of "x,y" -> directions that oneways on that tile currently block. */
	getOnewayBlocks() {
		const flipped = (this.world.buttonState % 2 === 1) || (this.world.waterHeld);
		const opposite = { up: "down", down: "up", left: "right", right: "left" };
		const blocks = new Map();

		for (const entity of this.world.getEntities("oneway")) {
			const { x, y, dir } = entity.data;
			const key = `${Math.floor(x)},${Math.floor(y)}`;
			if (!blocks.has(key)) blocks.set(key, new Set());
			blocks.get(key).add(flipped ? dir : opposite[dir]);
		}

		return blocks;
	}

	isOnewayBlocked(fromX, fromY, toX, toY, blocks = this.getOnewayBlocks()) {
		const blocked = blocks.get(`${toX},${toY}`);
		if (!blocked) return false;

		return (toX > fromX && blocked.has("right")) ||
			(toX < fromX && blocked.has("left")) ||
			(toY > fromY && blocked.has("down")) ||
			(toY < fromY && blocked.has("up"));
	}
	isBrunkBlocked(tileX, tileY) {
		const x = tileX + 0.5;
		const y = tileY + 0.5;

		return Object.values(this.world.entities).some(entity =>
			entity.constructor.name === "Brunk" &&
			entity.currentAnimation !== "death" &&
			entity.hitboxes.some(h => x > h.x && x < h.x + h.w && y > h.y && y < h.y + h.h)
		);
	}
}