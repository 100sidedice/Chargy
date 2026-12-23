const SPEED = 0.1;     // tiles per frame
const CATCH = 0.65;    // grab distance
const TURN = 0.25;     // leeway for turning at a junction
const COOLDOWN = 500;  // ms before you can grab again

export default class Wire {
    constructor(world, spriteData, data) {
        Object.assign(this, {world, spriteData, data, type: "wire"});
    }

    update() {
        for (const player of Object.values(this.world.players)) {
            if (player.wireCooldown > performance.now()) continue;
            if (player.wire === this) this.ride(player);
            else if (!player.wire) this.tryAttach(player);
        }
    }

    draw() {}

    nearest({x, y}) {
        const dist = node => Math.hypot(node.x - x, node.y - y);
        return this.data.nodes.reduce((a, b) => dist(b) < dist(a) ? b : a);
    }

    tryAttach(player) {
        const node = this.nearest(player);
        const dx = player.x - node.x, dy = player.y - node.y;
        if (Math.hypot(dx, dy) >= CATCH) return;

        const horizontal = (node.left || node.right) &&
            (!(node.up || node.down) || Math.abs(dy) < Math.abs(dx));
        const clamp = (d, back, forward) => Math.max(back ? -0.5 : 0, Math.min(forward ? 0.5 : 0, d));

        player.x = node.x + (horizontal ? clamp(dx, node.left, node.right) : 0);
        player.y = node.y + (horizontal ? 0 : clamp(dy, node.up, node.down));
        player.vx = player.vy = 0;
        player.wire = this;
        window.soundMan?.play("cling", 0.8, 0.7);
    }

    ride(player) {
        const ix = Math.round(player.input.getAxis(player.inputMap.x));
        const iy = Math.round(player.input.getAxis(player.inputMap.y));
        if (ix === 1 && iy === 1) return this.release(player, 0, 0); // down-right hops off
        if (!ix && !iy) return;

        let node = this.nearest(player);
        if (iy && (iy < 0 ? node.up : node.down) && Math.abs(player.x - node.x) <= TURN) {
            player.x = node.x;
            player.y += iy * SPEED;
        } else if (ix && (ix < 0 ? node.left : node.right) && Math.abs(player.y - node.y) <= TURN) {
            player.y = node.y;
            player.x += ix * SPEED;
        } else { // pushing toward an unconnected side
            player.x += ix * SPEED;
            player.y += iy * SPEED;
        }
        player.collide();

        node = this.nearest(player);
        const dx = player.x - node.x, dy = player.y - node.y;
        if ((!node.left && dx < -0.5) || (!node.right && dx > 0.5) ||
            (!node.up && dy < -0.5) || (!node.down && dy > 0.5)) {
            this.release(player, ix, iy);
        }
    }

    release(player, ix, iy) {
        player.wire = null;
        player.wireCooldown = performance.now() + COOLDOWN;
        player.vx = ix * SPEED;
        player.vy = iy * SPEED;
    }
}