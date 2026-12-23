import Geometry from "../tilemaps/Geometry.js";
import createEntity from "./entities.js";

const MARKABLE = new Set(["grassgoober", "battery", "pump", "robogoober", "rocktobot"]);
const isMarkable = entity => MARKABLE.has(entity.constructor.name.toLowerCase());

export default class Player {
    constructor(world, x, y, w, h, name, inputMap, input) {
        this.x = x;
        this.y = y;
        this.w = w;
        this.h = h;
        this.vx = 0;
        this.vy = 0;
        this.world = world;
        this.input = input;
        this.canJump = false;
        this.canBounce = false;
        this.flip = false; 
        this.hotKey = false;
        this.hotKeyPressed = false;
        this.gravity = 0.008;
        this.inputMap = inputMap;
        this.name = name;
        
        this.charge = 1;
        this.charging = false;
        this.chargeTarget = null;
        this.chargePulses = [];
        this.chargeParticleSettings = {
            count: 20,
            color: "#00FFFF",
            sizeMin: 0.05,
            sizeMax: 0.15,
            speedMin: 0.02,
            speedMax: 0.05,
            speedHomeMax: 0.1,
            targetRadius: 0.1,
            homingStrength: 0.03
        };
        this.chargeParticles = [];
        this.chargeColor = "#00FFFF";
        this.chargeCallback = () => {};

        this.overchargedImage = null;
        this.shrink = 2/16; // shrink player hitbox to tiles for better feeling collisions
        this.buffer = 2/16;
        this.bounced = false; // whether the player has bounced on the current jump
        this.jumpedSinceGround = false;
        this.jumpPeakSoundPlayed = false;
        this.visible = true; // whether the player is visible (used for rocket countdown)
        this.immunity = 0; 
        this.lastTimeSinceImmunity = 0;

        this.hasDisk = false;
    }
    update(){
        this.immunity -= performance.now() - this.lastTimeSinceImmunity;
        this.lastTimeSinceImmunity = performance.now();
        if (this.charge >= 2) this.immunity = 200;
        if (this.charging && this.immunity > 0) this.immunity = 200;
        const abilityPressed = this.input.getAxis("Ability") > 0;
        this.hotKeyPressed = abilityPressed && !this.hotKey;
        const useAbility = this.hotKeyPressed;
        this.hotKey = abilityPressed;
        if(this.world.levelTransition.active) {
            this.chargePulses = [];
            return;
        }
        const x = this.input.getAxis(this.inputMap.x);
        const y = this.input.getAxis(this.inputMap.y);
        if (x > 0) this.flip = false;
        else if (x < 0) this.flip = true;
        if (window.flightMode) {
            this.wire = null;
            this.vx = 0;
            this.vy = 0;
            this.x += x * 0.1;
            this.y += y * 0.1;
            return;
        }
        const canUseAbility = useAbility && (this.charge >= 2 || this.hasDisk);
        const abilityColor = this.charge >= 2 && this.charge < 3 ? "#ff0000" : "#00FFFF";
        // charge particles
        this.updateChargeParticles();
        this.chargeColor = this.charge >= 2 && this.charge < 3 ? "#ff0000" : "#00FFFF";
        if (canUseAbility) {
            const inputX = this.input.getAxis(this.inputMap.x);
            const inputY = this.input.getAxis(this.inputMap.y);
            let dir = "right";
            if (this.flip) dir = "left";
            if (this.hasDisk) {
                if (inputX > 0.5) dir = "right";
                if (inputX < -0.5) dir = "left";
                if (inputY < -0.5) dir = "up";
                if (inputY > 0.5) dir = "down";
                if (window.soundMan) window.soundMan.play("disk-throw", 0.5);
                let key = `disk${Math.random()}`;
                this.world.entities[key] = createEntity("disk", this.world, this.world.images["disk"], this.world.spriteData["disk"], {x: Math.floor(this.x+0.5), y: Math.floor(this.y+0.5), direction: dir, creationSource:this, charge: this.charge});
                if (this.charge === 1) this.charge = 0;
                this.world.entities[key].onDeath = () => {delete this.world.entities[key];};
                this.hasDisk = false;
            } else {
                this.charge -= 1;
                this.fireChargePulse(this.flip ? -1 : 1, abilityColor);
            }
        }
        this.updateChargePulses();
        if (this.charge < 0 && this.charging) {
            this.charge = 0;
            this.charging = false;
        }
        if (this.charge < 0) this.charge = 0;
        if (this.wire) return; // skip normal movement if in wire, since wire handles movement
        Object.values(this.world.entities).forEach(entity => entity.prePlayerCollision?.(this));
        this.collide()
        const bounds = this.world.regionBounds ?? {
            left: 0,
            top: 0,
            right: this.world.region.width,
            bottom: this.world.region.height
        };
        // if outside of world bounds, reset to spawn
        if (this.x + this.vx < bounds.left) {
            this.x = bounds.left;
            this.vx = 0;
        }
        if (this.y + this.vy < bounds.top) {
            this.y = bounds.top;
            this.vy = 0;
        }
        if (this.x + this.vx > bounds.right - this.w) {
            this.x = bounds.right - this.w;
            this.vx = 0;
        }
        if (this.y + this.vy > bounds.bottom - this.h) {
            this.y = bounds.bottom - this.h;
            this.vy = 0;
            this.canJump = true;
            this.jumpedSinceGround = false;
            this.jumpPeakSoundPlayed = false;
        }
        this.x += this.vx;
        this.y += this.vy;
        
        if (y < -0.1 && this.canJump) {
            this.vy = -0.15;
            this.canJump = false;
            this.jumpedSinceGround = true;
            this.jumpPeakSoundPlayed = false;
        }
        // if hold down, fast fall
        if (y > 0.5 || (!this.canBounce && this.canJump)) {
            // fast fall if either holding down or we had bounced
            this.vy += 0.008; // fast fall multiplier
        }
        if (!this.world.hoardMode || this.name !== "chargy") this.vy += this.gravity;
        else {this.vy += this.gravity * 0.5;this.x += this.vx/2;} // in hoard mode, makes the leader easier to control
        if (this.jumpedSinceGround && !this.jumpPeakSoundPlayed && this.vy >= 0) {
            if (window.soundMan) window.soundMan.play("click", this.world.hoardMode ? 0.5 : 1);
            this.jumpPeakSoundPlayed = true;
        }
        this.vx += x/60;
        // apply friction
        this.vx *= 0.8;        
    }
    setCharge(amount, color){
        if (this.charge < amount - 1) return;
        if (this.charge < amount) {
            this.world.ParticleManager.spawnAt(this.x+0.5, this.y+0.5, {"speed": 0.1, "colors": [color]});
            window.soundMan.play("battery", 1);
            this.charge = amount;
        }
    }
    draw(ctx){
        if (!this.visible) return;
        this.drawChargeParticles(ctx);
        let player = "chargy";
        if (this.name === "powery" || this.name === "chargy-clone") player = "powery";
        let image = this.world.images[`${player}`];
        if (this.charge >= 1) {
            image = this.world.images[`${player}_charged`];
            if (player === "chargy" && this.chargeColor === "#ff0000") {
                image = this.getOverchargedImage(image);
            }
        }
        let dir = "_eye";
        // if vy < 0, show eye up
        if (this.vy < -0.05) {
            dir = "_eye_up";
        }
        // if holding down, show eye down
        if (this.input.getAxis(this.inputMap.y) > 0.5 || this.vy > 0.05) {
            dir = "_eye_down";
        }
        let eyeImage = this.world.images[`${player}${dir}`];
        ctx.save();
        ctx.translate(this.x + this.w * 0.5,this.y + this.h * 0.5);
        ctx.scale(1-(this.shrink*2), 1-(this.shrink*2)); // scale up to tile size based on shrink amount
        if (this.flip) {
            ctx.scale(-1, 1);
        }
        ctx.drawImage(
            image,
            -this.w * 0.5,
            -this.h * 0.5,
            this.w,
            this.h
        );
        ctx.drawImage(
            eyeImage,
            -this.w * 0.5,
            -this.h * 0.5,
            this.w,
            this.h
        );

        ctx.restore();
        this.drawChargePulses(ctx);
        if (this.hasDisk) {
            this.world.drawText("Use ability to throw disk", this.x + 0.5, this.y - 0.1, "#FFFFFF99", 0.2, "#00000099");
        }
    }
    getOverchargedImage(image){
        if (this.overchargedImage) return this.overchargedImage;
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const imageContext = canvas.getContext("2d");
        imageContext.drawImage(image, 0, 0);
        const pixels = imageContext.getImageData(0, 0, image.width, image.height);
        const maskIndex = (15 * image.width) * 4;
        const maskColor = [pixels.data[maskIndex], pixels.data[maskIndex + 1], pixels.data[maskIndex + 2]];
        for (let index = 0; index < pixels.data.length; index += 4) {
            if (pixels.data[index] === maskColor[0] && pixels.data[index + 1] === maskColor[1] && pixels.data[index + 2] === maskColor[2]) {
                pixels.data[index] = 255;
                pixels.data[index + 1] = 0;
                pixels.data[index + 2] = 0;
            }
        }
        imageContext.putImageData(pixels, 0, 0);
        this.overchargedImage = canvas;
        return this.overchargedImage;
    }
    /**
     * Spawns a charge particle at the player's center.
     */
    spawnChargeParticles() {
        if (this.chargeParticles.length >= this.chargeParticleSettings.count) return;

        const angle = Math.random() * Math.PI * 2;
        const settings = this.chargeParticleSettings;
        const speed = settings.speedMin + Math.random() * (settings.speedMax - settings.speedMin);
        const size = settings.sizeMin + Math.random() * (settings.sizeMax - settings.sizeMin);

        this.chargeParticles.push({
            x: this.x + this.w / 2,
            y: this.y + this.h / 2,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size,
            lifetime: 0
        });
    }

    /**
     * Updates particles travelling toward the current charge target.
     */
    updateChargeParticles() {
        if (this.charge > 0 && this.charging && this.chargeTarget) {
            this.spawnChargeParticles();
        }

        if (!this.chargeTarget || typeof this.chargeTarget.getChargeTarget !== "function") {
            this.chargeParticles = [];
            return;
        }

        const target = this.chargeTarget.getChargeTarget();
        const settings = this.chargeParticleSettings;

        this.chargeParticles.forEach(p => {
            const dx = target.x - p.x;
            const dy = target.y - p.y;
            const dist = Math.hypot(dx, dy);

            if (dist > 0) {
                p.vx += (dx / dist) * settings.homingStrength;
                p.vy += (dy / dist) * settings.homingStrength;

                const speed = Math.hypot(p.vx, p.vy);
                const maxSpeed = settings.speedHomeMax * 2;

                if (speed > maxSpeed) {
                    p.vx = (p.vx / speed) * maxSpeed;
                    p.vy = (p.vy / speed) * maxSpeed;
                }
            }

            p.x += p.vx;
            p.y += p.vy;
            p.lifetime += 1 / 60;
        });

        this.chargeParticles = this.chargeParticles.filter(p => {
            const dist = Math.hypot(target.x - p.x, target.y - p.y);
            if (dist < settings.targetRadius * (p.lifetime + 1)) {
                const amount = 1 / settings.count;
                this.chargeCallback(this.charge, amount);
                this.charge = Math.max(0, this.charge - amount);
                return false;
            }
            return true;
        });
    }

    /**
     * Draws the player's active charge particles.
     * @param {CanvasRenderingContext2D} ctx
     */
    drawChargeParticles(ctx) {
        this.chargeParticles.forEach(p => {
            ctx.fillStyle = this.chargeColor;
            ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        });
    }
    fireChargePulse(direction, color) {
        const width = 4 / 16;
        const height = 3 / 16;
        const centerY = this.y + this.h / 2;
        const x = direction > 0
            ? this.x + this.w + 0.05
            : this.x - width - 0.05;
        this.chargePulses.push({
            x,
            y: centerY - height / 2,
            width,
            height,
            direction,
            color:"#ffd900",
            level: this.world.level
        });
        this.world.ParticleManager.spawnAt(x + width / 2, centerY, {
            count: 8,
            speed: 0.2,
            direction: direction > 0 ? 0 : Math.PI,
            spread: Math.PI / 4,
            life: 250,
            size: 1 / 16,
            colors: ["#ff5100"]
        });
        this.world.ParticleManager.spawnAt(x + width / 2, centerY, {
            count: 3,
            speed: 0.25,
            direction: direction > 0 ? 0 : Math.PI,
            spread: Math.PI / 6,
            life: 250,
            size: 1 / 16,
            colors: ["#ff9900"]
        });
    }
    updateChargePulses() {
        const speed = 0.2;
        this.chargePulses = this.chargePulses.filter(pulse => {
            if (pulse.level !== this.world.level) return false;
            let firstHit = null;
            const considerHit = (type, target, rect) => {
                const distance = this.chargePulseDistance(pulse, rect);
                if (distance !== null && (!firstHit || distance < firstHit.distance)) {
                    firstHit = { type, target, distance };
                }
            };

            Object.values(this.world.entities).forEach(entity => {
                const reacts = typeof entity.getPulseHitbox === "function" &&
                    (typeof entity.toggleFromPulse === "function" || typeof entity.onChargePulseHit === "function");
                if (!reacts && !isMarkable(entity)) return;
                considerHit("enemy", entity, entity.getPulseHitbox?.() ?? { x: entity.x, y: entity.y, w: 1, h: 1 });
            });
            this.world.getCollisions().forEach(rect => {
                if (!rect.projectilePassThrough) considerHit("terrain", null, rect);
            });
            Object.values(this.world.phones).forEach(phone => {
                considerHit("phone", phone, { x: phone.x, y: phone.y, w: phone.w, h: phone.h });
            });

            if (firstHit && firstHit.distance <= speed) {
                pulse.x += pulse.direction * firstHit.distance;
                const impactX = pulse.direction > 0 ? pulse.x + pulse.width : pulse.x;
                const impactY = pulse.y + pulse.height / 2;
                if (firstHit.type === "phone") {
                    const phone = firstHit.target;
                    if (phone.chargeable && phone.charge < phone.maxCharge) {
                        phone.charge = Math.min(phone.maxCharge, phone.charge + 1);
                    }
                    if (window.soundMan) window.soundMan.play("robotShock", 0.5);
                } else if (firstHit.type === "enemy") {
                    firstHit.target.toggleFromPulse?.();
                    firstHit.target.onChargePulseHit?.();
                    const enemyName = firstHit.target.constructor?.name;
                    if (isMarkable(firstHit.target)) {
                        for (const disk of this.world.getEntities("disk")) {
                            if (disk.creationSource === this) disk.mark(firstHit.target);
                        }
                    }
                    if (enemyName === "RoboGoober" || enemyName === "Rocktobot") {
                        if (window.soundMan) window.soundMan.play("robotShock", 0.5);
                    } else if (window.soundMan) {
                        window.soundMan.play("shockHit", 0.5);
                    }
                } else if (firstHit.type === "terrain" && window.soundMan) {
                    window.soundMan.play("shockHit", 0.5);
                }
                this.world.ParticleManager.spawnAt(impactX, impactY, {
                    count: 12,
                    speed: 0.1,
                    size: 1 / 16,
                    colors: [pulse.color]
                });
                return false;
            }

            pulse.x += pulse.direction * speed;
            const bounds = this.world.regionBounds ?? {
                left: 0,
                right: this.world.region.width
            };
            if (pulse.x + pulse.width < bounds.left || pulse.x > bounds.right) return false;
            return true;
        });
    }
    chargePulseDistance(pulse, rect) {
        if (!rect || pulse.y + pulse.height <= rect.y || pulse.y >= rect.y + rect.h) return null;
        if (pulse.direction > 0) {
            if (rect.x + rect.w < pulse.x) return null;
            return Math.max(0, rect.x - (pulse.x + pulse.width));
        }
        if (rect.x > pulse.x + pulse.width) return null;
        return Math.max(0, pulse.x - (rect.x + rect.w));
    }
    drawChargePulses(ctx) {
        const p = 1 / 16;
        for (const pulse of this.chargePulses) {
            const x = Math.floor(pulse.x * 16) / 16;
            const y = Math.floor(pulse.y * 16) / 16;
            ctx.fillStyle = pulse.color;
            for (const [dx, dy, w] of [[0, 1, 3], [2, 0, 1], [2, 2, 1], [3, 1, 1]]) {
                const px = pulse.direction > 0 ? dx : 4 - dx - w;
                ctx.fillRect(x + px * p, y + dy * p, w * p, p);
            }
        }
    }

    //
    // Collision methods
    //
    /**
     * Returns the player's hitbox.
     */
    getHitbox(){
        return {
            x: this.x+this.shrink,
            y: this.y+this.shrink,
            w: this.w-this.shrink*2,
            h: this.h-this.shrink*2
        }
    }
    kill({resetPhones = true,resetCharge = false,sprite=null},deathDelay=100) {
        if (window.flightMode) return;
        if (this.world.levelTransition.active) return;
        if (sprite === "lava" && this.immunity > 0) return;
        this.world.animMan.shakeCamera().then(() => {
            if (sprite && typeof sprite === "object") {
                if (sprite.currentAnimation) sprite.currentAnimation = "attack"
                if (sprite.attackDir) sprite.attackDir = this.x < sprite.x ? -1 : 1;
                if (sprite.attackedPlayer) sprite.attackedPlayer = this;
                if (sprite.frame) sprite.frame = 1;
            }
            if (resetPhones) {
                Object.values(this.world.phones).forEach(phone => {
                    phone.disconnectSource(this);
                    phone.charge = 0;
                });
                this.chargeParticles = [];
                this.charging = false;
            }
            if (resetCharge) {
                this.charge = 0;
            }
            setTimeout(() => {
                this.world.resetPlayer(this);
            }, deathDelay);
        });
    }
    /**
     * Check collision with the player, given a hitbox and options. If collision occurs, player is set to spawn, animation is played.
     * @param {*} hitbox 
     * @param {*} options
     * @param {boolean} options.death - whether to kill the player on collision
     * @param {number} options.buffer - buffer around hitbox for collision detection
     * @param {boolean} options.resetPhones - whether to reset phones on collision
     * @param {boolean} options.resetCharge - whether to reset charge on collision
     * @param {object} options.sprite - the sprite that is colliding with the player
     * @param {number} deathDelay - the delay before resetting the player
     * @returns {boolean} - true if collision occurs, false otherwise
     */
    checkCollision(hitbox, {death=true,resetPhones = true,resetCharge = false,sprite=null} = {},deathDelay=100) {
        if(this.world.levelTransition.active) return;
        const playerHitbox = this.getHitbox();
        if (playerHitbox.x < hitbox.x + hitbox.w &&
            playerHitbox.x + playerHitbox.w > hitbox.x &&
            playerHitbox.y < hitbox.y + hitbox.h &&
            playerHitbox.y + playerHitbox.h > hitbox.y) {
            if (death) this.kill({resetPhones,resetCharge,sprite},deathDelay);
            return true;
        }
        return false;
    }
    /**
     * Check radial collision with the player, given a radius and center point.
     * @param {number} radius - the radius of the circle
     * @param {number} centerX - the x-coordinate of the circle's center
     * @param {number} centerY - the y-coordinate of the circle's center
     * @param {object} options - the options for the radial collision
     * @param {number} options.buffer - buffer around hitbox for collision detection
     * @param {boolean} options.death - whether to kill the player on collision
     * @param {boolean} options.resetPhones - whether to reset phones on collision
     * @param {boolean} options.resetCharge - whether to reset charge on collision
     * @param {object} options.sprite - the sprite that is colliding with the player
     * @param {number} options.deathDelay - the delay before resetting the player
     * @returns {boolean} - true if the player is colliding with the circle, false otherwise
     */
    checkRadialCollision(radius, centerX, centerY, {buffer=0,death=true,resetPhones = true,resetCharge = false,sprite=null} = {},deathDelay=100) {
        const hit = Math.hypot(this.x + this.w / 2 - centerX, this.y + this.h / 2 - centerY) < radius + buffer;
        if (hit && death) this.kill({resetPhones, resetCharge, sprite}, deathDelay);
        return hit;
    }
    collide(extraCollisions = [], onCollide = () => {}) {
        if (window.flightMode) return;
        this.collidingSides = {top: false, bottom: false, left: false, right: false};
        for (const poly of this.world.getCollisions()) this.collideTile(poly, 0.1);
        for (const poly of extraCollisions) {
            const collision = this.collideTile(poly, 0.3);
            if (collision) onCollide(collision);
        }
        if (!this.world.ignorePlayerCollisionUntilSeparated) this.collidePlayers();
    }

    resolve(rect, bounce) {
        const {x, y, w, h} = this.getHitbox();
        return Geometry.spriteToTile({x, y}, {x: this.vx, y: this.vy}, {x: w, y: h},
            {x: rect.x, y: rect.y}, {x: rect.w, y: rect.h}, this.buffer, bounce);
    }

    markSides(collided) {
        for (const side in collided) this.collidingSides[side] ||= collided[side];
    }

    land() {
        this.canJump = true;
        this.jumpedSinceGround = false;
        this.jumpPeakSoundPlayed = false;
    }

    collideTile(poly, minBounceSpeed) {
        const bounce = this.vy > minBounceSpeed && this.input.getAxis(this.inputMap.y) > 0.5 &&
            (this.canBounce || this.charge >= 1);
        const collision = this.resolve(poly, bounce ? 1 : 0);
        if (!collision.collided) return;

        if (!poly.ignoreX) this.x = collision.pos.x - this.shrink;
        if (!poly.ignoreY) this.y = collision.pos.y - this.shrink;
        if (collision.collided.bottom) {
            if (this.vy > 0.05) {
                const hoard = this.world.hoardMode;
                window.soundMan?.play("land", Math.min(hoard ? 0.5 : 1, this.vy / (hoard ? 0.1 : 0.3)));
            }
            this.canBounce = !bounce;
            this.land();
            if (bounce) {
                this.input.releaseAutoBounce();
                this.world.ParticleManager.spawnAt(this.x + 0.5, this.y + 0.9 - this.shrink,
                    {speed: 0.1 + this.vy, accelY: 0, accelX: 0.7, colors: [this.chargeColor]});
            }
        }
        this.vx = collision.vlos.x;
        this.vy = collision.vlos.y;
        this.markSides(collision.collided);
        return collision;
    }

    collidePlayers() {
        for (const other of Object.values(this.world.players)) {
            if (other === this) continue;
            const collision = this.resolve(other.getHitbox(), 0.2);
            if (!collision.collided) continue;

            const {top, bottom, left, right} = collision.collided;
            const sides = this.collidingSides;
            this.x = collision.pos.x - this.shrink;
            this.y = collision.pos.y - this.shrink;
            // conservation of momentum
            this.vy = (!sides.bottom && top && other.vy > 0) || (!sides.top && bottom && other.vy < 0)
                ? other.vy : collision.vlos.y;
            this.vx = (!sides.right && left && other.vx > 0) || (!sides.left && right && other.vx < 0)
                ? other.vx : collision.vlos.x;
            if (!sides.top && bottom) this.land();
            this.markSides(collision.collided);
        }
    }
}