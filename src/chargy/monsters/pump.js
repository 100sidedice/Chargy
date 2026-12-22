import {AnimatedEntity} from "./entity.js"

export default class Pump extends AnimatedEntity {
    constructor(world, img, spriteData, data) {
        super(world, img, spriteData, data);
        this.lightType = "pump";
        this.attackHitbox = {
            x: data.x,
            y: data.y,
            w: data.w ?? 1,
            h: data.h ?? 1,
            shape: "rect"
        };
		this.wx = data.wX ?? data.x;
		this.wy = data.wY ?? data.y-2;
        this.showLabel = false;
    }

    update() {
        this.advanceAnimation();
        this.collide();
    }
    collide() {
		this.attackHitbox = {x: this.x + 0.4, y: this.y + 0.4, w: 0.2, h: 0.2};
		const box = this.attackHitbox;
		const touching = Object.values(this.world.entities).some(disk =>
			disk.type === "disk" && disk.x < box.x + box.w &&
			disk.x + disk.width / 16 > box.x &&
			disk.y < box.y + box.h &&
			disk.y + disk.height / 16 > box.y
		);
		if (!touching) {
			this.triggered = false;
			return;
		}
		const water = this.world.waterManager;
		if (this.triggered || water.simulationActive) return;
		this.triggered = true;
		const started = water.startSimulation(this.wx, this.wy, () => {this.setAnimation("idle");});
		if (started) this.setAnimation("pump");
	}
}
