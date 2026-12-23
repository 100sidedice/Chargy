
/**
 * Base class for world entities.
 */
export class Entity {
	constructor(world, img, spriteData, data = {}) {
		this.world = world;
		this.img = img;
		this.spriteData = spriteData;
		this.data = data;

		this.x = data.x;
		this.y = data.y;
		this.width = spriteData?.w ?? 16;
		this.height = spriteData?.h ?? 16;
	}
}

export class SimpleEntity {
	constructor(world,data){
		this.world = world;
		this.data = data;
		this.x = data.x;
		this.y = data.y;
		if (data.w) this.w = data.w;
		if (data.h) this.h = data.h;
	}
}

/**
 * Base class for entities with sprite-sheet animations.
 */
export class AnimatedEntity extends Entity {
	constructor(world, img, spriteData, data = {}, initialAnimation = "idle") {
		super(world, img, spriteData, data);

		this.animations = spriteData.animations;
		this.currentAnimation = initialAnimation;
		this.frame = 0;
		this.frameTimer = 0;
	}

	/**
	 * Switches the current animation.
	 * @param {string} name - Animation name.
	 * @param {boolean} reset - Whether to reset the animation frame.
	 */
	setAnimation(name, reset = true) {
		if (this.currentAnimation === name && !reset) return;

		this.currentAnimation = name;

		if (reset) {
			this.frame = 0;
			this.frameTimer = 0;
		}
	}

	/**
	 * Advances the current animation by one tick.
	 * @param {boolean} loop - Whether the animation should loop.
	 * @returns {boolean} Whether the animation has completed.
	 */
	advanceAnimation(loop = true) {
		const animation = this.animations[this.currentAnimation];

		this.frameTimer++;

		if (this.frameTimer < animation.frameRate) return false;

		this.frameTimer = 0;
		this.frame++;

		if (this.frame < animation.frames) return false;

		if (loop) {
			this.frame = 0;
		} else {
			this.frame = animation.frames - 1;
			return true;
		}

		return false;
	}

	/**
	 * Returns the current animation data.
	 * @returns {object} Current animation configuration.
	 */
	getCurrentAnimation() {
		return this.animations[this.currentAnimation];
	}

    draw(ctx){
        const anim = this.getCurrentAnimation();
        ctx.drawImage(
            this.img,
            this.frame * this.spriteData.w,
            anim.row * this.spriteData.h,
            this.spriteData.w,
            this.spriteData.h,
            this.x,
            this.y,
            this.width/16,
            this.height/16
        );
    }
	drawAnimation(ctx) {
		const anim = this.animations[this.currentAnimation];
		if (!anim || !this.img) return;
		const frameX = this.width * this.frame;
		const frameY = this.height * anim.row;
		const drawSize = 1 / 16;
		ctx.save();
		ctx.drawImage(this.img, frameX, frameY, this.width, this.height, this.x, this.y, this.width * drawSize, this.height * drawSize);
		ctx.restore();
	}
}
