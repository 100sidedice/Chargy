export default class Ice {
    constructor(world, data) {
        this.world = world;
        this.hitboxes = [{
            x: data.x,
            y: data.y+0.4,
            w: data.w ?? 1,
            h: (data.h ?? 1) - 0.6,
            projectilePassThrough: true
        }];
    }
}
