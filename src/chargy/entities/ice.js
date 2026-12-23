import {SimpleEntity} from "./entity.js";
export default class Ice extends SimpleEntity {
    constructor(world, data) {
        super(world, data);
        this.hitboxes = [{
            x: this.x,
            y: this.y+0.4,
            w: this.w ?? 1,
            h: (this.h ?? 1) - 0.6
        }];
    }
}
