export default class Spawn {
    constructor(world, img, spriteData, data) {
        this.world = world;
        this.img = img;
        this.spriteData = spriteData;
        this.data = data;
        this.lightType = "spawn";
        this.x = data.x;
        this.y = data.y;
        this.currentAnimation = "idle";
        this.frame = 0;
        this.frameTimer = 0;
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
        const animation = this.spriteData.animations[this.currentAnimation];
        this.frameTimer++;
        if (this.frameTimer >= animation.frameRate) {
            this.frameTimer = 0;
            this.frame++;
            if (this.frame >= animation.frames) {
                this.currentAnimation = "idle";
                this.frame = 0;
            }
        }
        this.collide();
    }
    collide(){
        if(this.currentAnimation === "attack")return;
        if (! this.data.connectedTo) return;
        this.attackHitbox = {
            x: this.x+0.4,
            y: this.y+0.4,
            w: 1-0.8,
            h: 1-0.8
        }
        Object.values(this.world.players).forEach(player => {
            this.showLabel = false;
            const buffer = 0.4; // Small buffer to make collision feel more fair
            const playerHitbox = player.getHitbox();
            if(playerHitbox.x < this.attackHitbox.x + this.attackHitbox.w&&
                playerHitbox.x + playerHitbox.w > this.attackHitbox.x &&
                playerHitbox.y < this.attackHitbox.y + this.attackHitbox.h &&
                playerHitbox.y + playerHitbox.h > this.attackHitbox.y &&
                this.data.connectedTo.length > 1
            ){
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
        const animation = this.spriteData.animations[this.currentAnimation];
        ctx.drawImage(
            this.img,
            this.frame * this.spriteData.w,
            animation.row * this.spriteData.h,
            this.spriteData.w,
            this.spriteData.h,
            this.data.x,
            this.data.y,
            1,
            1
        );
        if (this.data.level !== this.world.level){
            this.world.drawText(this.data.level, this.x + 0.5, this.y + 0.5, "#FFFFFF99", 0.2, "#00000099");
        }
        if (this.showLabel && this.data.connectedTo){
            const nextLevel = this.getNextLevel();
            this.world.drawText(`Go to level ${nextLevel}?`, this.x + 0.5, this.y + 0.1, "#FFFFFF99", 0.2, "#00000099");
        }
    }
}
