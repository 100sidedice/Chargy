import Geometry from "../../tilemaps/Geometry.js";

export default class Lava {
    constructor(world, data){
        this.world = world;
        this.data = data;
        this.attackHitbox = {
            x: data.x,
            y: data.y+0.5,
            w: data.w ?? 1,
            h: data.h ?? 1-0.5,
            shape: "rect"
        };
        this.cooldown = 0;
        this.chargeGrace = new WeakMap();
    }            
    update(){
        if (this.cooldown > 0) this.cooldown--;
        for (const player of Object.values(this.world.players)) {
            const graceFrames = this.chargeGrace.get(player) ?? 0;
            if (player.charging) this.chargeGrace.set(player, 12);
            this.collide(player);
            if (!player.charging && graceFrames > 0) this.chargeGrace.set(player, graceFrames - 1);
        }
    }
    draw(ctx){}
    collide(player){
        const immuneCharge = this.data.immuneCharge ?? 2;
        const graceFrames = this.chargeGrace.get(player) ?? 0;
        if (this.world.levelTransition.active || this.cooldown > 0 || player.charging || graceFrames > 0 || (player.charge > immuneCharge - 1 && player.charge <= immuneCharge)) return;
        const playerHitbox = player.getHitbox();
        if (!Geometry.rectCollide(
            playerHitbox,
            {x: playerHitbox.w, y: playerHitbox.h},
            this.attackHitbox,
            {x: this.attackHitbox.w, y: this.attackHitbox.h}
        )) return;
        this.cooldown = 30;
        player.x = this.world.levelData[this.world.level].playerX;
        player.y = this.world.levelData[this.world.level].playerY;
        player.vx = 0;
        player.vy = 0;
        player.charging = false;
        player.chargeCallback = ()=>{};
        this.chargeGrace.delete(player);
        Object.values(this.world.phones).forEach(phone => {
            phone.charge = 0;
            phone.charging = false;
            phone.connectedPlayers = [];
        });
        this.world.shakeCamera();
    }
}
