export default class Glass {
    constructor(world, data) {
        this.world = world;
        this.hitboxes = [{
            x: data.x,
            y: data.y,
            w: data.w ?? 1,
            h: data.h ?? 1,
            projectilePassThrough: true
        }];
    }
    update() {}
    draw() {}
}
