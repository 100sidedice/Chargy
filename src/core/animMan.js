import {Bezier, getEffect, createKeyframe} from "../camera/Camera.js";
// Container for the games animations.
export default class AnimationManager {
    constructor(world) {
        this.world = world;
    }
    async startPhoneTransition(phone) {
        if (this.world.world !== "spacestation" && !phone.load && phone.goto !== this.world.level) {
            const completedLevels = window.saver.getData("completedLevels") ?? {};
            completedLevels[this.world.world] ??= {};
            completedLevels[this.world.world][this.world.level] = true;
            window.saver.setData(completedLevels, "completedLevels");
            const savedTnt = window.saver.getData("tnt") ?? {};
            for (const id in savedTnt) {
                const tntData = savedTnt[id];
                if (tntData.stayUntil !== this.world.level) continue;
                if (tntData.world === this.world.world) {
                    const layer = this.world.tilemap.layers.blockDecor;
                    tntData.blockDecor.forEach(({ index, tile }) => {
                        layer.tiles[index] = tile;
                    });
                }
                delete savedTnt[id];
            }
            window.saver.setData(savedTnt, "tnt");
            window.saver.save();
        }
        await this.world.Camera.clearKeyframes();
        this.world.Camera.addKeyframe("start", createKeyframe({
            "name": "start",
            "duration": 1000,
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 1, 'y': 0}, {'x': 1, 'y': 1}]),
            "effects": new Map()
            .set("fade", getEffect("fade", "#00000000"))
            .set("rotate", getEffect("rotate", 0))
            .set("scale", getEffect("scale", 1, 1))
            .set("pos", getEffect("pos", -1, -1, false, true))
            ,
            "onEnd": async () => {
                await this.world.switchLevel(this.world.level+1, phone.goto, phone.load);
                this.world.Camera.playKeyframe();
                window.soundMan.play("transition", 0.5);
            }
        }));
        this.world.Camera.addKeyframe("phone", createKeyframe({
            "name": "phone",
            "duration":10,
            "bezier": new Bezier([{'x': 0.0, 'y': 1.0}, {'x': 1, 'y': 1}]), // starts slow then goes fast.
            "effects": new Map()
            .set("fade", getEffect("fade", "#000000FF"))
            .set("rotate", getEffect("rotate", 30))
            .set("scale", getEffect("scale", 5, 5))
            .set("pos", getEffect(
                "pos",
                phone.x - this.world.cameraOffset.x,
                phone.y - this.world.cameraOffset.y
            ))
            ,
            "onEnd": async () => {
                this.world.Camera.playKeyframe();
            }
        }))
        this.world.Camera.addKeyframe("center", createKeyframe({
            "name": "center",
            "duration":1000, // 1 second duration
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 1, 'y': 0}, {'x': 1, 'y': 1}]), // starts slow then goes fast.
            "effects": new Map()
            .set("fade", getEffect("fade", "#000000FF"))
            .set("rotate", getEffect("rotate", 0))
            .set("scale", getEffect("scale", 1.2, 1.2))
            .set("pos", getEffect("pos", -1, -1))
            ,
            "onEnd": async () => {
                this.world.Camera.playKeyframe();
                this.world.levelTransition.active = false;
                window.soundMan.play("land", 0.5, 0.2);
            }
        }))
        this.world.Camera.addKeyframe("fadeIn", createKeyframe({
            "name": "fadeIn",
            "duration": 1000,
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 1, 'y': 0}, {'x': 1, 'y': 1}]),
            "effects": new Map()
                .set("fade", getEffect("fade", "#00000000"))
                .set("rotate", getEffect("rotate", 0))
                .set("scale", getEffect("scale", 1, 1))
                .set("pos", getEffect("pos", -1, -1, false, true))
            ,
        }));

        this.world.Camera.addAnimation("start", "phone", "center", "fadeIn");
        this.world.Camera.playKeyframe();
        window.soundMan.play("transition", 0.5);
    }
    async shakeCamera() {
        // reset level transition in case it's already active, so we can replay the shake effect
        this.world.levelTransition.active = false;
        window.soundMan.play("death", 0.5);
        await this.world.Camera.clearKeyframes();
        this.world.Camera.addKeyframe("shake", createKeyframe({ // the starting keyframe
            "name":"shake",
            "duration":300, // 1 second duration
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 0.104, 'y': 0.978}, {'x': 1.0, 'y': 1.0}],[{'x': 0, 'y': 1.0}, {'x': 0.494, 'y': 1}, {'x': 0.504, 'y': 0}, {'x': 1, 'y': 0}]), // starts slow then goes fast.
            "effects": new Map()
            .set("shake", getEffect("shake", 0.1, 0.2))
            .set("fade", getEffect("fade", "#FF000000"))
            ,
            "onEnd": async () => {
               
            }
        }));
        this.world.Camera.addKeyframe("red", createKeyframe({
            "name": "red",
            "duration": 100, // 1 second duration
            "bezier": new Bezier(), // starts slow then goes fast.
            "effects": new Map()
            .set("shake", getEffect("shake", 10, 5))
            .set("fade", getEffect("fade", "#FF000066"))
            ,
        }));
        this.world.Camera.addAnimation("shake", "red");
        this.world.Camera.playKeyframe();
    }
    async shakeRocket() {
        // start preloading the cutscene
        this.world.CutsceneManager.preload("toSpacestation");
        // reset level transition in case it's already active, so we can replay the shake effect
        this.world.levelTransition.active = false;
        window.soundMan.play("rocket", 1);
        await this.world.Camera.clearKeyframes();
        this.world.Camera.addKeyframe("shake", createKeyframe({ // the starting keyframe
            "name":"shake",
            "duration":5000, // 1 second duration
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 0.104, 'y': 0.978}, {'x': 1.0, 'y': 1.0}],[{'x': 0, 'y': 1.0}, {'x': 0.494, 'y': 1}, {'x': 0.504, 'y': 0}, {'x': 1, 'y': 0}]), // starts slow then goes fast.
            "effects": new Map()
            .set("shake", getEffect("shake", 0.1, 0.2))
            ,
            "onEnd": async () => {
               this.world.Camera.playKeyframe(); 
            }
        }));
        this.world.Camera.addKeyframe("red", createKeyframe({
            "name": "red",
            "duration": 500, // 1 second duration
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 0.104, 'y': 0.978}, {'x': 1.0, 'y': 1.0}]), // starts slow then goes fast.
            "effects": new Map()
            .set("shake", getEffect("shake", 10, 5))
            .set("fade", getEffect("fade", "#00000000"))
            ,
            "onEnd": async () => {
                // play cutscene
                this.world.musicMan.stop();
                await this.world.CutsceneManager.play("toSpacestation");
                await this.world.switchLevel(101, null, "spacestation"); 
                window.soundMan.play("transition", 0.5); 
                this.world.Camera.playKeyframe(); 
            }
        }));
        this.world.Camera.addKeyframe("fade", createKeyframe({
            "name": "fade",
            "duration": 1000, // 1 second duration
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 0.896, 'y': 0.88}, {'x': 1.0, 'y': 1.0}]), // starts fast then goes slow.
            "effects": new Map()
            .set("shake", getEffect("shake", 0, 0))
            .set("fade", getEffect("fade", "#000000FF"))
            ,
            "onEnd": async () => {
                Object.values(this.world.players).forEach(player => {
                    player.visible = true;
                })
            }
        }));
        this.world.Camera.addKeyframe("end", createKeyframe({
            "name": "end",
            "duration": 1000, // 1 second duration
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 0.104, 'y': 0.978}, {'x': 1.0, 'y': 1.0}]), // starts slow then goes fast.
            "effects": new Map()
            .set("shake", getEffect("shake", 0, 0))
            .set("fade", getEffect("fade", "#00000000"))
            ,
        }));
        this.world.Camera.addAnimation("shake", "red", "fade", "end");
        this.world.Camera.playKeyframe();
    }
}