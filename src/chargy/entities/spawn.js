import {AnimatedEntity} from "./entity.js"

export default class Spawn extends AnimatedEntity{
    constructor(world, img, spriteData, data) {
        super(world, img, spriteData, data);
        this.lightType = "spawn";
        this.attackHitbox = {
            x: data.x,
            y: data.y,
            w: data.w ?? 1,
            h: data.h ?? 1,
            shape: "rect"
        };
        this.showLabel = false;
    }

    update() {
        this.advanceAnimation();
        this.collide();
    }
    collide(){
        if (!this.data.connectedTo) return;
        this.attackHitbox = {
            x: this.x+0.4,
            y: this.y+0.4,
            w: 1-0.8,
            h: 1-0.8
        }
        Object.values(this.world.players).forEach(player => {
            this.showLabel = false;
            if (player.checkCollision(this.attackHitbox, {death:false}) && this.data.connectedTo.length > 1) {
                this.showLabel = true;
                const nextLevel = this.getNextLevel();
                const selector = this.world.players[0];
                if (selector.hotKeyPressed){
                    selector.hotKeyPressed = false;
                    this.world.switchLevel(nextLevel,nextLevel, null,true)
                }
            }
        });
    }
    getNextLevel() {
        const connectedTo = this.data.connectedTo;
        const currentIndex = connectedTo.indexOf(this.world.level);
        return connectedTo[(currentIndex + 1) % connectedTo.length];
    }

    draw(ctx) {
        super.draw(ctx);
        if (this.data.level !== this.world.level){
            this.world.drawText(this.data.level, this.x + 0.5, this.y + 0.5, "#FFFFFF99", 0.2, "#00000099");
        }
        if (this.showLabel && this.data.connectedTo){
            const nextLevel = this.getNextLevel();
            this.world.drawText(`Go to level ${nextLevel}?`, this.x + 0.5, this.y + 0.1, "#FFFFFF99", 0.2, "#00000099");
        }
    }
}
