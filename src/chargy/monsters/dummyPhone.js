const PHONE_IMAGES = {
    red: "phone",
    green: "greenphone",
    orange: "orangephone",
    purple: "purplephone"
};

export default class DummyPhone {
    constructor(world, data) {
        this.world = world;
        this.data = data;
        const imageKey = PHONE_IMAGES[data.color];
        const levelWorld = world.levelData[data.level]?.world;
        if (!imageKey || !levelWorld) {
            console.debug(`Invalid dummyPhone color or level: ${data.color}, ${data.level}`);
        }
        this.image = world.images[imageKey];
        this.completed = Boolean(
            window.saver?.getData(
                "completedLevels",
                levelWorld,
                data.level
            )
        );
    }
    update() {}
    draw(ctx) {
        const frameWidth = this.image.width / 12;
        const frame = this.completed ? 11 : 0;
        ctx.drawImage(
            this.image,
            frame * frameWidth,
            0,
            frameWidth,
            this.image.height,
            this.data.x,
            this.data.y,
            1,
            1
        );
        ctx.save();
        ctx.fillStyle = "white";
        ctx.font = "0.02rem Pixelify Sans, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(this.data.level, this.data.x + 0.5, this.data.y + 0.6);
        ctx.restore();
    }
}
