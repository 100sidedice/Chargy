export default class barrier {
    constructor(world, data) {
        this.world = world;
        this.hitboxes = [{
            x: data.x,
            y: data.y,
            w: data.w ?? 1,
            h: data.h ?? 1,
            projectilePassThrough: true
        }];
        this.x = data.x;
        this.y = data.y;
        this.w = data.w ?? 1;
        this.h = data.h ?? 1;
        this.type = "barrier";
    }
}
