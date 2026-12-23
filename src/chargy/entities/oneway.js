import {Entity} from "./entity.js";
export default class Oneway extends Entity {
    constructor(world, img, spriteData, data){
        super(world, img, spriteData, data);
        this.attackHitbox = {
            x: this.x,
            y: this.y,
            w: 1,
            h: 1,
            shape: "rect",
            dir: this.data.dir,
            ignoreX: this.data.dir === "up" || this.data.dir === "down",
            ignoreY: this.data.dir === "left" || this.data.dir === "right"
        }
        this.lastChecked = 0;
        this.variant = data.variant ?? "oneway"
    }
    update(){
        for (const player of Object.values(this.world.players))this.collide(player);
    }
    matchRot(dir){
        switch (dir){
            case "up": return 0;
            case "down": return -Math.PI;
            case "left": return -Math.PI/2;
            case "right": return Math.PI/2;
            default: return 0;
        }
    }
    getRot(dir){
        let rot = this.matchRot(dir);
        // When buttons are pressed, it's reversed.
        if (!isLocked(this.variant) && (this.world.buttonState % 2 === 1 || this.world.waterHeld)) {
            rot += Math.PI;
        }
        // Normalize to -PI, -PI/2, 0 or PI/2
        const quarter = Math.round(rot / (Math.PI / 2));
        return (((quarter + 2) % 4 + 4) % 4 - 2) * (Math.PI / 2);
    }
    draw(ctx){
        const rot = this.getRot(this.data.dir);
        ctx.save();
        ctx.translate(this.data.x + 0.5, this.data.y + 0.5);
        ctx.rotate(rot);
        const offset = this.spriteData.variants[this.variant] * 16
        ctx.drawImage(this.img, offset, 0, this.spriteData.w, this.spriteData.h, -0.5, -0.5, 1, 1);
        ctx.restore();
    }
    collide(player){
        const rot = this.getRot(this.data.dir);
        if (rot === 0 && player.vy < 0) return;
        if (rot === -Math.PI && player.vy > 0) return;
        if (rot === -Math.PI / 2 && player.vx < 0) return;
        if (rot === Math.PI / 2 && player.vx > 0) return;

        if (isLocked(this.variant) && player.input.getAxis(player.inputMap.y) === 1) {
            this.lastChecked = performance.now();
            return;
        }

        if (performance.now() - this.lastChecked < 100) return;

        player.collide([this.attackHitbox]);
    }
}
function isLocked(variant){
    return variant.includes("locked");
}