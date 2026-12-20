export default class Battery {
	constructor(world, img, spriteData, data) {
		this.world = world;
		this.img = img;
		this.x = data.x;
		this.y = data.y;
		this.width = spriteData.w;
		this.height = spriteData.h;
		this.animations = spriteData.animations ?? {};
		this.currentAnimation = "idle";
		this.frame = 0;
		this.frameTimer = 0;
		this.amount = data.amount ?? 1;
		this.radius = data.radius ?? 0.75;
		if (this.amount === 2) this.img = world.images["overcharge"];
	}

	collide() {
		Object.values(this.world.players).forEach(player => {
			const colliding = player.checkRadialCollision(this.radius,this.x + 0.5,this.y + 0.5,{buffer: 0,death: false,resetPhones: false,resetCharge: false});
			let colors = ["#41c9ff", "#ff0000"];
            if (colliding) player.setCharge(this.amount, colors[this.amount-1]);
		});
		// Check collision with disks
		Object.values(this.world.entities).forEach(entity => {
			if (entity.constructor.name === "Disk") {
				// entities don't have the same collision helper.
				const dx = entity.x + 0.5 - (this.x + 0.5);
				const dy = entity.y + 0.5 - (this.y + 0.5);
				const distance = Math.sqrt(dx * dx + dy * dy);
				const colliding = distance < this.radius + 0.5; // Disk radius is 0.5
				if (colliding) entity.charge = this.amount;
				// Spawn particles when a disk collides with the battery
				if (colliding && entity.charge < this.amount) {
					this.world.ParticleManager.spawnAt(this.x+0.5, this.y+0.5, {"speed": 0.1, "colors": ["#41c9ff", "#ff0000"][this.amount-1]});
				}
			}
		});
	}

	update() {
		if (this.destroyed) return;
		this.updateAnimation();
		this.collide();
	}

	updateAnimation() {
		const anim = this.animations[this.currentAnimation];
		if (!anim) return;

		this.frameTimer++;
        
		if (this.frameTimer >= anim.frameRate) {
			this.frameTimer = 0;
			this.frame++;
			if (this.frame >= anim.frames) this.frame = 0;
		}
	}

	draw(ctx) {
		const anim = this.animations[this.currentAnimation];
		if (!anim || !this.img) return;
		const frameX = this.width * this.frame;
		const frameY = this.height * anim.row;
		const drawSize = 1 / 16;
		ctx.save();
		ctx.drawImage(this.img, frameX, frameY, this.width, this.height, this.x, this.y, this.width * drawSize, this.height * drawSize);
		ctx.restore();
	}
}
