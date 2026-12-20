export default class Phone {
	constructor(world, x, y, w, h, maxCharge = 5, goto = 1, load = null, other) {
		this.x = x;
		this.y = y;
		this.w = w;
		this.h = h;
		this.vx = 0;
		this.vy = 0;
		this.goto = goto;
		this.load = load;

		this.world = world;
		this.frame = 0;
		this.charging = false;
		this.players = world.players;
		this.charge = 0;
		this.maxCharge = maxCharge;
		this.connectedSources = [];
		this.completed = Boolean(
			this.load && window.saver?.getData("completedLevels", this.load, this.goto)
		);

		this.attackHitbox = {
			shape: "circle",
			x: this.x + this.w / 2,
			y: this.y + this.h / 2,
			r: 0.5
		};

		this.otherData = other;
		this.chargeable = true;

		if (window.saver && this.otherData && this.otherData.hash && this.otherData.saveUntil) {
			const savedCharge = window.saver.getData("phones")?.[this.otherData.hash]?.charge;

			if (savedCharge !== undefined) {
				this.charge = savedCharge;

				if (this.charge >= this.maxCharge) {
					this.charge = this.maxCharge;
					this.chargeable = false;
				}
			}
		}
	}

	/**
	 * Returns the phone's center position for incoming charge particles.
	 */
	getChargeTarget() {
		return {x: this.x + this.w / 2, y: this.y + this.h / 2};
	}

	/**
	 * Connects a charge source to this phone.
	 * @param {object} source
	 */
	connectSource(source) {
		if (!source || source.charge <= 0 || !this.chargeable) return;
		if (source.charging && source.chargeTarget !== this) return;

		source.charging = true;
		source.chargeTarget = this;
		source.chargeCallback = (currCharge, amount) => {
			if (this.charge >= this.maxCharge) return;

			this.charge = Math.min(this.maxCharge, this.charge + amount);

			if (window.soundMan) {
				window.soundMan.play(
					"pop",
					0.2,
					Math.max(0.2, Math.min(0.8, this.charge / this.maxCharge / 2))
				);
			}
		};

		if (!this.connectedSources.includes(source)) {
			this.connectedSources.push(source);
		}
	}

	/**
	 * Disconnects a source from this phone.
	 * @param {object} source
	 */
	disconnectSource(source) {
		if (!source) return;

		if (source.chargeTarget === this) {
			source.charging = false;
			source.chargeTarget = null;
			source.chargeCallback = () => {};
			source.chargeParticles = [];
		}

		this.connectedSources = this.connectedSources.filter(item => item !== source);
	}

	/**
	 * Finds charge sources close enough to connect to this phone.
	 */
	findChargeSources() {
		const sources = [
			...Object.values(this.players),
			...Object.values(this.world.entities).filter(entity => entity.type === "disk")
		];

		sources.forEach(source => {
			if (!source || source.charge <= 0 || source.charging || source.chargeTarget) return;

			const sourceX = source.x + 0.5;
			const sourceY = source.y + 0.5;
			const target = this.getChargeTarget();
			const dist = Math.hypot(target.x - sourceX, target.y - sourceY);

			if (dist < 1) this.connectSource(source);
		});
	}

	/**
	 * Removes exhausted sources and disconnects when the phone is full.
	 */
	updateConnections() {
		this.connectedSources = this.connectedSources.filter(source => {
			if (!source || source.charge <= 0 || this.charge >= this.maxCharge) {
				this.disconnectSource(source);
				return false;
			}

			return true;
		});

		this.charging = this.connectedSources.length > 0;
	}

	update() {
		if (this.chargeable && this.charge < this.maxCharge) {
			this.findChargeSources();
		}

		this.updateConnections();

		if (this.charge >= this.maxCharge) {
			this.charge = this.maxCharge;
			this.connectedSources.slice().forEach(source => this.disconnectSource(source));
			this.charging = false;
		}

		if (this.charge > 0) {
			this.frame = Math.min(10, Math.floor((this.charge / this.maxCharge) * 10) + 1);
		}
	}

	draw(ctx) {
		let image = this.world.images["phone"];

		if (this.load === "world1") image = this.world.images["greenphone"];
		if (this.load === "spacestation") image = this.world.images["purplephone"];
		if (this.load === "factory") image = this.world.images["orangephone"];

		const frameWidth = image.width / 12;
		const frame = this.completed || this.charge >= this.maxCharge
			? 11
			: this.charge > 0
				? this.frame
				: 0;

		ctx.drawImage(
			image,
			frame * frameWidth,
			0,
			frameWidth,
			image.height,
			this.x,
			this.y,
			this.w,
			this.h
		);

		if (this.load) {
			ctx.save();
			ctx.fillStyle = "white";
			ctx.font = "0.02rem Pixelify Sans, sans-serif";
			ctx.textAlign = "center";
			ctx.fillText(this.goto, this.x + this.w / 2, this.y + this.h / 2 + 0.1);
			ctx.restore();
		}
	}
}