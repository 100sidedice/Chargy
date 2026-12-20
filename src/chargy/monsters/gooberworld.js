import {Entity} from "./entity.js";

export default class GooberWorld extends Entity{
    constructor(world, img, spriteData, data){
        super(world, img, spriteData, data);
    }
    draw(ctx){
        ctx.drawImage(this.img, 0, 0, this.spriteData.w, this.spriteData.h, this.x, this.y, 3, 3);
    }
}