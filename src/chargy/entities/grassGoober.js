import { AnimatedEntity } from "./entity.js";

export default class GrassGoober extends AnimatedEntity {
    constructor(world, img, spriteData, data){
        super(world, img, spriteData, data, "walk");
        this.path = data.path;
        this.speed = data.speed ?? 0.02;
        this.nextPoint = 1;
        this.lastDir = 1;
        this.attackDir = 1;
        this.attackedPlayer = null;
        this.pulseConfusedTimer = 0;
    }
    update(){
        if (this.pulseConfusedTimer > 0) {
            this.pulseConfusedTimer--;
            if (this.pulseConfusedTimer === 16 || this.pulseConfusedTimer === 8) {
                this.lastDir *= -1;
            }
            return;
        }
        this.advanceAnimation();
        if(this.currentAnimation === "attack" && this.frame === 0){
            this.setAnimation("walk");
        }
        const target = this.path[this.nextPoint];
        const dx = target.x - this.x;
        const dy = target.y - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if(dist < this.speed){
            this.x = target.x;
            this.y = target.y;
            this.nextPoint = (this.nextPoint + 1) % this.path.length;
        } else {
            this.x += (dx / dist) * this.speed;
            this.y += (dy / dist) * this.speed;
        }
        if (dx > 0) this.lastDir = 1;
        else if (dx < 0) this.lastDir = -1;

        this.collide();
    }
    getPulseHitbox() {
        return {
            x: this.x,
            y: this.y,
            w: this.width / 16,
            h: this.height / 16
        };
    }
    onChargePulseHit() {
        this.pulseConfusedTimer = 24;
        this.currentAnimation = "walk";
        this.frame = 0;
        this.frameTimer = 0;
        this.attackedPlayer = null;
        this.world.ParticleManager.spawnTextAt(this.x + this.width / 32, this.y - 0.1, "?", {
            color: "#fff",
            life: 700,
            size: 0.65
        });
    }
    draw(ctx){
        const anim = this.animations[this.currentAnimation];
        const framex = this.width * this.frame;
        const framey = this.height * anim.row; // Assuming single row of animations
        let dir = this.lastDir;
        if (this.currentAnimation === "attack") {
            dir = this.attackDir;
        }
        if (dir === -1) {
            ctx.save();
            ctx.scale(-1, 1);
            ctx.drawImage(this.img, framex, framey, this.width, this.height, -this.x - this.width/16, this.y, this.width/16, this.height/16);
            ctx.restore();
        } else {
            ctx.drawImage(this.img, framex, framey, this.width, this.height, this.x, this.y, this.width/16, this.height/16);
        }
    }
    collide(){
        if(this.currentAnimation === "attack")return;
        this.attackHitbox = {x: this.x+0.4, y: this.y+0.4, w: 1-0.8, h: 1-0.8}
        Object.values(this.world.players).forEach(player => {
            player.checkCollision(this.attackHitbox, {buffer: 0.4, resetPhones: true, resetCharge: false, sprite: this});
        });
    }
    setPatrolPath() {
        const y = Math.floor(this.y);
        let left = Math.floor(this.x);
        let right = left;
        while (!this.world.isLevelTileBlocked(left - 1, y) && this.world.hasLevelTile(left - 1, y + 1)) left--;
        while (!this.world.isLevelTileBlocked(right + 1, y) && this.world.hasLevelTile(right + 1, y + 1)) right++;
        if (left === right) {
            this.path = [
                { x: this.x - 0.1, y: this.y },
                { x: this.x + 0.1, y: this.y }
            ];
        }
        this.path = [
            { x: left, y: this.y },
            { x: right, y: this.y }
        ];
    }
    static getPatrolPath(world, enemyData) {
        const y = Math.floor(enemyData.y);
        let left = Math.floor(enemyData.x);
        let right = left;
        while (!world.isLevelTileBlocked(left - 1, y) && world.hasLevelTile(left - 1, y + 1)) left--;
        while (!world.isLevelTileBlocked(right + 1, y) && world.hasLevelTile(right + 1, y + 1)) right++;
        if (left === right) {
            return [
                { x: enemyData.x - 0.1, y: enemyData.y },
                { x: enemyData.x + 0.1, y: enemyData.y }
            ];
        }
        return [
            { x: left, y: enemyData.y },
            { x: right, y: enemyData.y }
        ];
    }
}