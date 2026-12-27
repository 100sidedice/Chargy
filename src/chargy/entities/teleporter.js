import {AnimatedEntity} from "./entity.js";
import Geometry from "../../tilemaps/Geometry.js"

export default class Teleporter extends AnimatedEntity {
	constructor(world, img, spriteData, data) {
		super(world, img, spriteData, data);
		this.amount = data.amount ?? 1;
		this.radius = data.radius ?? 0.5;
		this.linked = {x: data.wx, y: data.wy};
		this.drawLayer = "bg"
	}

	collide() {
		// Player collision
		Object.values(this.world.players).forEach(player => {
			const colliding = player.checkRadialCollision(this.radius,this.x + 0.5,this.y + 0.5,{death: false});
			if (colliding) {
				player.x = this.linked.x;
				player.y = this.linked.y;
				window.soundMan.play("portal",1)
				this.world.ParticleManager.spawnAt(this.linked.x+0.5, this.linked.y+0.5, {"speed": 0.1, "colors": ["#ff41df"]});
			}
			const chargeParticles = player.chargePulses;
			chargeParticles.forEach((particle) => {
				if (Geometry.radialCollision(particle.x, particle.y, 0.2, this.x + 0.5, this.y + 0.5, this.radius)) {
					console.log(particle);
					particle.x = this.linked.x+0.5;
					particle.y = this.linked.y+0.5;
					window.soundMan.play("portal",1)
					this.world.ParticleManager.spawnAt(this.linked.x+0.5, this.linked.y+0.5, {"speed": 0.1, "colors": ["#ff41df"]});
				}
			});
		});

		this.world.getEntities().forEach((entity) => {
			const r=0.5//using so I don't have to type 0.5 a thousand times.
			if (entity.type === "disk") {
				if (!Geometry.radialCollision(entity.x+0.5, entity.y+0.5, r, this.x+r, this.y+r, 0.25)) 
					return;
				entity.x = this.linked.x;
				entity.y = this.linked.y;
				if (entity.pathMode === "initial") {
					entity.path = null;
					entity.initialPath();
				}
			}
			if (entity.type === "grassgoober") {
				if (!Geometry.radialCollision(entity.x+0.5, entity.y+0.5,r,this.x+r,this.y+r, this.radius)) 
					return;
				entity.x = this.linked.x;
				entity.y = this.linked.y;
				// new patrol path
				entity.setPatrolPath();
			}
		})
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
		const anim = this.animations[this.currentAnimation];
		if (!anim || !this.img) return;
		const frameX = this.width * this.frame;
		const drawSize = 1 / 16;
		ctx.save();
		ctx.drawImage(this.img, frameX, this.height, this.width, this.height, this.x, this.y, this.width * drawSize, this.height * drawSize);
		ctx.drawImage(this.img, frameX, 0, this.width, this.height, this.linked.x, this.linked.y, this.width * drawSize, this.height * drawSize);
		ctx.restore();
	}
}
