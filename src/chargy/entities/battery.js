import {AnimatedEntity} from "./entity.js";
export default class Battery extends AnimatedEntity {
	constructor(world, img, spriteData, data) {
		super(world, img, spriteData, data);
		this.amount = data.amount ?? 1;
		this.radius = data.radius ?? 0.75;
		if (this.amount === 2) this.img = world.images["overcharge"];
	}

	collide() {
		// Player collision
		Object.values(this.world.players).forEach(player => {
			const colliding = player.checkRadialCollision(this.radius,this.x + 0.5,this.y + 0.5,{death: false});
			let colors = ["#41c9ff", "#ff0000"];
            if (colliding) player.setCharge(this.amount, colors[this.amount-1]);
		});
		// Check collision with disks
		Object.values(this.world.entities).forEach(entity => {
			if (entity.constructor.name === "Disk") {
				const dx = entity.x + 0.5 - (this.x + 0.5);
				const dy = entity.y + 0.5 - (this.y + 0.5);
				const distance = Math.sqrt(dx * dx + dy * dy);
				const colliding = distance < this.radius + 0.5;
				if (colliding && entity.charge < this.amount) {
					entity.charge = this.amount;
					window.soundMan.play("battery",1)
					this.world.ParticleManager.spawnAt(this.x+0.5, this.y+0.5, {"speed": 0.1, "colors": ["#41c9ff", "#ff0000"][this.amount-1]});
				}
			}
		});
	}

	shield(){
		this.amount = 2;
		this.img = this.world.images["overcharge"];
	}
	update() {
		if (this.destroyed) return;
		this.advanceAnimation();
		this.collide();
	}

	draw(ctx) {
		this.drawAnimation(ctx);
	}
}
