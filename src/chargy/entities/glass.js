import {SimpleEntity} from "./entity.js";
export default class Glass extends SimpleEntity {
    constructor(world, data) {
        super(world, data);
        this.hitboxes = [{
            x: this.x,
            y: this.y,
            w: this.w ?? 1,
            h: this.h ?? 1,
            projectilePassThrough: true
        }];
        this.type = "glass";
    }
}
