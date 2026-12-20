import {Entity} from "./entity.js";

export default class Rocket extends Entity {
    constructor(world, img, spriteData, data){
        super(world, img, spriteData, data);
        const tempCanvas = document.createElement("canvas");
        tempCanvas.width = img.width;
        tempCanvas.height = img.height;
        const tempCtx = tempCanvas.getContext("2d");
        tempCtx.drawImage(img, 0, 0);
        const imageData = tempCtx.getImageData(0, 0, img.width, img.height);
        for (let i = 0; i < imageData.data.length; i += 4) {
            imageData.data[i] = Math.min(255, imageData.data[i] * 1.2); // R
            imageData.data[i + 1] = Math.min(255, imageData.data[i + 1] * 1.2); // G
            imageData.data[i + 2] = Math.min(255, imageData.data[i + 2] * 1.4); // B
        }
        tempCtx.putImageData(imageData, 0, 0);
        this.img = new Image();
        this.img.src = tempCanvas.toDataURL();
        this.anim = "static"
        this.attackHitbox = {
            x: this.x+0.5,
            y: this.y,
            w: 1,
            h:4,
            shape: "rect"
        }
    }
    update(){
        // if close to a player, set all players to invisible, start countdown
        const players = this.world.players;
        Object.values(players).forEach(player => {
            if (player.checkCollision(this.attackHitbox, {death: false})) this.countdown();
        })
        if (this.anim === "takeoff") this.data.y -= 0.1;
        
    }
    countdown(){
        if (this.anim === "active" || this.anim === "takeoff") return; // don't restart countdown if already active
        this.anim = "active";
        document.getElementById("Label").textContent = "3!!!";
        Object.values(this.world.players).forEach(player => {
            player.visible = false;
        })
        this.world.animMan.shakeRocket();
        // huh, let's do a countdown with setTimeouts, because why not?? why did i do this way.
        setTimeout(()=>{
            document.getElementById("Label").textContent = "2!!!!!";
            setTimeout(()=>{
                document.getElementById("Label").textContent = "1!!!!";
                setTimeout(()=>{
                    document.getElementById("Label").textContent = "0!!!!!!!!!";
                    this.anim = "takeoff";
                }, 1000)
            }, 1000)
        }, 1000)
    }
    draw(ctx){
        // in a 4x4 matrix, it's 2x4 centered.
        let startX = 16;
        let startY = this.spriteData["animations"][this.anim].row*64;
        if (this.anim === "takeoff" && this.frame === 1) startX += 4;
        ctx.drawImage(this.img, startX, startY, 64, 64, this.data.x, this.data.y+1, 4, 4);
    }
}