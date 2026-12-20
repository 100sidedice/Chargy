export default class SFXMan {
	constructor(files = {}, audioContext) {
		this.files = files;
		this.ctx = audioContext;
		this.buffers = {};
		this.masterGain = 1;
		this.playing = new Map();
	}

	async preload() {
		this.masterGain = this.ctx.createGain();
		this.masterGain.connect(this.ctx.destination);
		this.masterGain.gain.value = 5;

		for (const [name, file] of Object.entries(this.files)) {
			const response = await fetch(file);
			const arrayBuffer = await response.arrayBuffer();

			this.buffers[name] = await this.ctx.decodeAudioData(arrayBuffer);
		}
	}

	/**
	 * Plays a sound effect with optional overlap restrictions.
	 * @param {string} name Sound identifier.
	 * @param {number} volume Playback volume.
	 * @param {number} pitch Pitch from 0 to 1.
	 * @param {number} minOverlap Minimum remaining playback time before allowing overlap.
	 */
	play(name, volume = 1, pitch = 0.5, minOverlap = 0) {
		const buffer = this.buffers[name];
		if (!buffer) return;

		const instances = this.playing.get(name) || new Set();

		if (minOverlap === 0 && instances.size > 0) return;

		const now = this.ctx.currentTime;

		if (minOverlap > 0) {
			const active = [...instances].some(instance => instance.endTime - now > minOverlap);
			if (active) return;
		}

		const source = this.ctx.createBufferSource();
		const gain = this.ctx.createGain();

		source.buffer = buffer;
		source.playbackRate.value = 0.5 + pitch * 1.5;
		gain.gain.value = volume;

		source.connect(gain);
		gain.connect(this.masterGain);

		source.endTime = now + buffer.duration / source.playbackRate.value;

		instances.add(source);
		this.playing.set(name, instances);

		source.onended = () => {
			instances.delete(source);

			if (instances.size === 0) {
				this.playing.delete(name);
			}

			source.disconnect();
			gain.disconnect();
		};

		source.start();
	}

	/**
	 * Forcefully stops all active instances of a sound.
	 * @param {string} name Sound identifier.
	 */
	stop(name) {
		const instances = this.playing.get(name);
		if (!instances) return;

		for (const source of instances) {
			source.stop();
		}

		this.playing.delete(name);
	}

	/**
	 * Forcefully stops every active sound.
	 */
	stopAll() {
		for (const name of this.playing.keys()) {
			this.stop(name);
		}
	}

	setVolume(volume) {
		this.masterGain.gain.value = volume;
	}
}