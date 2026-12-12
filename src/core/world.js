import Tilemap from "../tilemaps/Tilemap.js";
import Player from "../chargy/player.js";
import Input from "../chargy/input.js";
import Phone from "../chargy/phone.js";
import Battery from "../chargy/battery.js";
import {Camera, Bezier, getEffect, createKeyframe} from "../camera/Camera.js";
import createMonsters from "../chargy/monsters/monsters.js";
import { generateFireflySpawns } from "../chargy/monsters/firefly.js";
import ParticleManager from "./particles.js";
import Lighting from "./lighting.js";
import musicMan from "./musicman.js";
import SFXMan from "./SFXMan.js";
import Texting from "./texting.js";
import CutsceneManager from "../camera/CutsceneManager.js";

const CAMERA_EXTENSION_DELAY = 100;

export default class World {
    constructor(canvas, ctx, rasterizeCanvas){
        this.rasterizeCanvas = rasterizeCanvas;
        this.tilemap = null;
        this.players = {};
        this.entities = {};
        this.phones = {};
        this.data = {};
        this.images = {};
        this.canvas = canvas;
        this.ctx = ctx;
        this.textRenderQueue = [];
        this.viewSize = null;
        this.extensionPadding = { left: 0, right: 0, top: 0, bottom: 0 };
        this.regionBounds = { left: 0, top: 0, right: 0, bottom: 0 };
        this.extensionRegions = [];
        this.cameraOffset = { x: 0, y: 0 };
        this.cameraExtensionState = { x: null, y: null };
        this.pendingCameraExtensionState = { x: null, y: null };
        this.cameraExtensionStateSince = { x: null, y: null };
        this.cameraPeekingBottom = false;
        this.pendingCameraPeekingBottom = false;
        this.cameraPeekingBottomSince = null;
        this.ParticleManager = new ParticleManager();
        this.lighting = new Lighting(this);
        this.collisions = [];

        this.level = 1;
        this.world = "world1";
        this.buttonState = 0; // button entity state
        this.ignorePlayerCollisionUntilSeparated = false;


        this.levelTransition = {
            active: false,
        };
        this.hoardMode = false;
        this.lastHoardTeleport = 0; 
        this.updateHandlers = {}; // for things like messages that need to attach to the update loop
    }
    syncPlayersFromSettings() {
        if (!this.input) return;
        const configuredPlayers = window.settings?.players ?? {
            "0": { name: "Chargy", controls: ["Axis1", "Axis2"] }
        };
        const activePlayers = this.hoardMode
            ? { "0": configuredPlayers["0"] ?? { name: "Chargy", controls: ["Axis1", "Axis2"] } }
            : configuredPlayers;
        let addedPlayer = false;

        if (!this.hoardMode) {
            Object.keys(this.players).forEach(id => {
                if (!Object.prototype.hasOwnProperty.call(activePlayers, id)) {
                    delete this.players[id];
                }
            });
        }

        const entries = Object.entries(activePlayers);
        entries.forEach(([id, settings]) => {
            const inputMap = !this.hoardMode && entries.length === 1
                ? { x: "SoloX", y: "SoloY" }
                : { x: settings.controls[0], y: settings.controls[1] };
            const name = settings.name.toLowerCase();
            if (this.players[id]) {
                this.players[id].name = name;
                this.players[id].inputMap = inputMap;
            } else {
                this.players[id] = new Player(this, 5, 5, 1, 1, name, inputMap, this.input);
                addedPlayer = true;
            }
        });
        if (addedPlayer && !this.hoardMode && entries.length === 2 && this.hasOverlappingPlayers()) {
            this.ignorePlayerCollisionUntilSeparated = true;
        }
    }
    hasOverlappingPlayers() {
        const players = Object.values(this.players);
        for (let i = 0; i < players.length; i++) {
            const hitbox = players[i].getHitbox();
            for (let j = i + 1; j < players.length; j++) {
                const otherHitbox = players[j].getHitbox();
                if (hitbox.x < otherHitbox.x + otherHitbox.w &&
                    hitbox.x + hitbox.w > otherHitbox.x &&
                    hitbox.y < otherHitbox.y + otherHitbox.h &&
                    hitbox.y + hitbox.h > otherHitbox.y) {
                    return true;
                }
            }
        }
        return false;
    }
    resetPlayer(player) {
        player.x = this.playerStart.x;
        player.y = this.playerStart.y;
    }
    hasLevelTile(x, y) {
        const tileX = Math.floor(x) + this.extensionPadding.left;
        const tileY = Math.floor(y) + this.extensionPadding.top;
        const tiles = this.region.layers.blocks;
        if (tileX < 0 || tileY < 0 || tileX >= this.region.width || tileY >= this.region.height) {
            return false;
        }
        return tiles[tileY * this.region.width + tileX] !== 0;
    }
    isLevelTileBlocked(x, y) {
        const tileX = Math.floor(x) + this.extensionPadding.left;
        const tileY = Math.floor(y) + this.extensionPadding.top;
        return tileX < 0 || tileY < 0 || tileX >= this.region.width || tileY >= this.region.height ||
            this.hasLevelTile(x, y);
    }
    detectRocktobotRange(enemyData) {
        const dir = enemyData.dir;
        const y = Math.floor(enemyData.y);
        let x = Math.floor(enemyData.x) + dir;
        let range = 0;
        while (!this.isLevelTileBlocked(x, y)) {
            range++;
            x += dir;
        }
        return range;
    }
    detectGooberPatrolPath(enemyData) {
        const y = Math.floor(enemyData.y);
        let left = Math.floor(enemyData.x);
        let right = left;
        while (!this.isLevelTileBlocked(left - 1, y) && this.hasLevelTile(left - 1, y + 1)) left--;
        while (!this.isLevelTileBlocked(right + 1, y) && this.hasLevelTile(right + 1, y + 1)) right++;
        if (left === right) {
            return [
                { x: enemyData.x - 0.1, y: enemyData.y },
                { x: enemyData.x + 0.1, y: enemyData.y }
            ];
        }
        return [
            { x: left, y: enemyData.y },
            { x: right, y: enemyData.y }
        ];
    }
    async preload(dataKey){
        const loading = document.getElementById("loading-text");
        this.mobileAbilityButton = document.getElementById("ability");
        loading.innerHTML = "Loading!!! <br> 1.Setup"
        this.level = window.saver.getData("info", "level") ?? 1;
        this.world = window.saver.getData("info", "world") ?? "world1";
        loading.innerHTML = "Loading!!! <br> Getting file paths"
        const data = await fetch(dataKey).then(res => res.json());
        console.log(this.level)
        window.saver.hook("before", "levelSave", () => {
            window.saver.setData(this.level, "info", "level");
            window.saver.setData(this.world, "info", "world");
        });
        this.data = data;
        this.CutsceneManager = new CutsceneManager(data);
        // load tilemap
        this.tilemap = new Tilemap();
        loading.innerHTML = "Loading!!! <br> Getting images and level data"
        const imagePaths = {
            phone: data["phone"],
            greenphone: data["greenphone"],
            purplephone: data["purplephone"],
            orangephone: data["orangephone"],
            battery: data["battery"],
            overcharge: data["overcharge"],
            rock: data["rock"],
            ...data["player-images"]
        };
        const [, levelData, spriteData] = await Promise.all([
            preloadImageArray(this.images, imagePaths),
            fetch(data["levels"]).then(res => res.json()),
            fetch(data["sprite-data"]).then(res => res.json())
        ]);
        this.levelData = levelData;
        this.spriteData = spriteData;
        // create phones based on level data

        loading.innerHTML = "Loading!!! <br> Getting sprites"
        const spriteImagePaths = {};
        for (let key in this.spriteData) {
            const sprite = this.spriteData[key];
            if(!sprite.filePath) {
                continue;
            };
            spriteImagePaths[key] = sprite.filePath;
        }
        await preloadImageArray(this.images, spriteImagePaths);
        
        // create player1
        this.input = new Input();
        this.syncPlayersFromSettings();
        // create 19 other players
        if (this.hoardMode) {
            for (let i = 1; i <= 49; i++) {
                this.players[i] = new Player(this, 5, 5, 1, 1, "chargy-clone", {"x":"Axis1", "y":"Axis2"}, this.input);
            }
            Object.values(this.players).forEach(player => {
                player.gravity = 0.015;
                player.shrink = 6/16;
                player.buffer = 1/16;
            })
        }
        this.mouseX = 0;
        this.mouseY = 0;
        window.addEventListener("mousemove", (e) => {
            this.mouseX = e.clientX;
            this.mouseY = e.clientY;
        })
        this.Camera = new Camera(this.canvas);
        this.lastChargeSteal = performance.now();
        this.chargeStealCooldown = 500; 
        this.bgParticles = 0;
        this.bgParticleCooldown = 200;// 1 second cooldown for spawning a new bg particle, to prevent spamming too many particles at start
        this.lastBgParticle = performance.now();
        
        
        // music
        loading.innerHTML = "Loading!!! <br> Loading music and sound effects";
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        this.musicMan = new musicMan({
            world1: data["world1-soundtrack"],
            factory: data["factory-soundtrack"],
            spacestation: data["spacestation-soundtrack"],
            lavaworld: data["lavaworld-soundtrack"],
            jungle: data["jungle-soundtrack"]
        }, audioContext);
        this.sfxMan = new SFXMan({
            land: data["land-sound"],
            click: data["click-sound"],
            battery: data["battery-sound"],
            death: data["death-sound"],
            brunkKill: data["brunk-kill-sound"],
            pop: data["pop-sound"],
            transition: data["transition-sound"],
            ding: data["ding-sound"],
            compute: data["compute-sound"],
            cling: data["cling-sound"],
            brunkLift: data["brunk-lift-sound"],
            rocket: data["rocket-sound"],
            robotShock: data["robot-shock-sound"],
            shockHit: data["shock-hit-sound"]
        }, audioContext);
        
        // texting system
        loading.innerHTML = "Loading!!! <br> Loading music, sound effects, and text.";
        this.texting = new Texting(this);
        await Promise.all([
            this.musicMan.preload(),
            this.sfxMan.preload(),
            this.texting.preload(data["messages"])
        ]);

        document.addEventListener("click", async () => {
            await this.musicMan.unlock();
        }, { once:true });
        // turn off loading text
        const loadingText = document.getElementById("loading-text");
        if (loadingText) loadingText.style.display = "none";
        loading.innerHTML = "Loading!!! <br> Heading to level " + this.level + "!";
        await this.switchLevel(this.level, this.level, this.world, true);
        // im exposing musicMan and sfxMan to window to allow entities and phones to play music and sfx without needing a reference to the world object
        window.musicMan = this.musicMan;
        window.soundMan = this.sfxMan;
        

        // connect reset level button to rese=t the current level
        // it throws a resetLevel event
        window.addEventListener("resetLevel", () => {
            this.switchLevel(this.level, this.level, this.world, true);
        })
        // connect to exitLevel
        window.addEventListener("exitLevel", () => {
            // relevant spacestation level
            if (this.world === "world1") this.switchLevel(101, 101, "spacestation", true);
            if (this.world === "factory") this.switchLevel(102, 102, "spacestation", true);
            if (this.world === "lavaworld") this.switchLevel(103, 103, "spacestation", true);
            if (this.world === "jungle") this.switchLevel(104, 104, "spacestation", true);
            if (this.world === "spacestation") this.switchLevel(this.level, this.level, this.world, true);
        })
        
    }
    getBaseCamera() {
        const region = this.region;
        const viewWidth = this.viewSize?.width ?? region.width;
        const viewHeight = this.viewSize?.height ?? region.height;

        const scale = Math.min(
            this.canvas.width / (viewWidth * region.tileSize),
            this.canvas.height / (viewHeight * region.tileSize)
        );

        const trueTileSize = region.tileSize * scale;

        const renderWidth = viewWidth * trueTileSize;
        const renderHeight = viewHeight * trueTileSize;

        const xOffset = (this.canvas.width - renderWidth) / 2;
        const yOffset = (this.canvas.height - renderHeight) / 2;

        return {
            xOffset,
            yOffset,
            trueTileSize
        };
    }
    updateExtensionCamera() {
        if (!this.viewSize || !this.region) return;
        const player = this.players[0] ?? Object.values(this.players)[0];
        if (!player) return;
        if (this.levelData[this.level]?.cameraMode === "follow") {
            const targetX = player.x + player.w / 2 - this.viewSize.width / 2;
            const targetY = player.y + player.h / 2 - this.viewSize.height / 2;
            const clampedX = Math.max(
                this.regionBounds.left,
                Math.min(targetX, this.regionBounds.right - this.viewSize.width)
            );
            const clampedY = Math.max(
                this.regionBounds.top,
                Math.min(targetY, this.regionBounds.bottom - this.viewSize.height)
            );
            this.cameraOffset.x += (clampedX - this.cameraOffset.x) * 0.15;
            this.cameraOffset.y += (clampedY - this.cameraOffset.y) * 0.15;
            return;
        }
        const downHeld = player.input.getAxis(player.inputMap.y) > 0.5;
        const wantsBottomPeek =
            this.extensionPadding.bottom > 0 &&
            player.y >= this.viewSize.height - 2 &&
            downHeld;
        const nextCameraExtensionState = { ...this.cameraExtensionState };

        if (player.x <= 0.5 && player.vx <0) {
            nextCameraExtensionState.x = "left";
        } else if (player.x + player.w >= this.viewSize.width) {
            nextCameraExtensionState.x = "right";
        } else if (nextCameraExtensionState.x === "left" && player.x > -0.5 && player.vx >= 0) {
            nextCameraExtensionState.x = null;
        } else if (nextCameraExtensionState.x === "right" && player.x + player.w <= this.viewSize.width - 1) {
            nextCameraExtensionState.x = null;
        }
        if (player.y <= -0.5) {
            nextCameraExtensionState.y = "top";
        } else if (player.y + player.h >= this.viewSize.height -0.5 && player.vy >= 0) {
            if (!wantsBottomPeek || player.y + player.h >= this.viewSize.height) {
                nextCameraExtensionState.y = "bottom";
            }
        } else if (nextCameraExtensionState.y === "top" && player.y >= 0) {
            nextCameraExtensionState.y = null;
        } else if (nextCameraExtensionState.y === "bottom" && (player.y+0.5 <= this.viewSize.height)) {
            nextCameraExtensionState.y = null;
        }
        const now = performance.now();
        ["x", "y"].forEach(axis => {
            const nextState = nextCameraExtensionState[axis];
            if (nextState === this.cameraExtensionState[axis]) {
                this.pendingCameraExtensionState[axis] = null;
                this.cameraExtensionStateSince[axis] = null;
            } else if (
                this.cameraExtensionStateSince[axis] === null ||
                this.pendingCameraExtensionState[axis] !== nextState
            ) {
                this.pendingCameraExtensionState[axis] = nextState;
                this.cameraExtensionStateSince[axis] = now;
            } else if (now - this.cameraExtensionStateSince[axis] >= CAMERA_EXTENSION_DELAY) {
                this.cameraExtensionState[axis] = nextState;
                this.pendingCameraExtensionState[axis] = null;
                this.cameraExtensionStateSince[axis] = null;
            }
        });

        const wantsCameraPeekingBottom =
            wantsBottomPeek && this.cameraExtensionState.y !== "bottom";
        if (wantsCameraPeekingBottom === this.cameraPeekingBottom) {
            this.pendingCameraPeekingBottom = wantsCameraPeekingBottom;
            this.cameraPeekingBottomSince = null;
        } else if (
            this.cameraPeekingBottomSince === null ||
            this.pendingCameraPeekingBottom !== wantsCameraPeekingBottom
        ) {
            this.pendingCameraPeekingBottom = wantsCameraPeekingBottom;
            this.cameraPeekingBottomSince = now;
        } else if (now - this.cameraPeekingBottomSince >= CAMERA_EXTENSION_DELAY) {
            this.cameraPeekingBottom = wantsCameraPeekingBottom;
            this.cameraPeekingBottomSince = null;
        }

        let targetX = 0;
        let targetY = 0;
        if (this.cameraExtensionState.x === "left") targetX = this.regionBounds.left;
        if (this.cameraExtensionState.x === "right") targetX = this.regionBounds.right - this.viewSize.width;
        if (this.cameraExtensionState.y === "top") targetY = this.regionBounds.top;
        if (this.cameraExtensionState.y === "bottom") {
            targetY = this.regionBounds.bottom - this.viewSize.height;
        } else if (this.cameraPeekingBottom) {
            targetY = Math.min(2, this.extensionPadding.bottom);
        }

        targetX = Math.max(this.regionBounds.left, Math.min(targetX, this.regionBounds.right - this.viewSize.width));
        targetY = Math.max(this.regionBounds.top, Math.min(targetY, this.regionBounds.bottom - this.viewSize.height));
        this.cameraOffset.x += (targetX - this.cameraOffset.x) * 0.15;
        this.cameraOffset.y += (targetY - this.cameraOffset.y) * 0.15;
    }
    getExtensionOpacity(extension) {
        if (this.levelData[this.level]?.cameraMode === "follow") return 1;
        const { edge, size, depth = 0 } = extension;
        if (!size) return 1;
        if (edge === "bottom" && this.cameraPeekingBottom) return 0.5;
        let progress = 0;
        if (edge === "top") progress = (-this.cameraOffset.y - depth) / size;
        if (edge === "bottom") progress = (this.cameraOffset.y - depth) / size;
        if (edge === "left") progress = (-this.cameraOffset.x - depth) / size;
        if (edge === "right") progress = (this.cameraOffset.x - depth) / size;
        progress = Math.max(0, Math.min(1, progress));
        const opacity = progress * progress * (3 - 2 * progress);
        if (edge === "bottom") {
            const peekProgress = Math.max(0, Math.min(1, (this.cameraOffset.y - depth) / 2));
            const peekOpacity = 0.5 * peekProgress * peekProgress * (3 - 2 * peekProgress);
            return Math.max(opacity, peekOpacity);
        }
        return opacity;
    }
    drawTilemap(){
        const { xOffset, yOffset, trueTileSize } = this.getBaseCamera();
        const regionX = xOffset - this.cameraOffset.x * trueTileSize;
        const regionY = yOffset - this.cameraOffset.y * trueTileSize;
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.rect(
            xOffset,
            yOffset,
            this.viewSize.width * trueTileSize,
            this.viewSize.height * trueTileSize
        );
        this.ctx.clip();
        this.tilemap.drawRegion(
            this.ctx,
            this.baseRegion,
            regionX,
            regionY,
            this.baseRegion.width * trueTileSize,
            this.baseRegion.height * trueTileSize
        );
        this.extensionRegions.forEach(extension => {
            this.ctx.save();
            this.ctx.globalAlpha = this.getExtensionOpacity(extension);
            this.tilemap.drawRegion(
                this.ctx,
                extension.region,
                regionX + extension.x * trueTileSize,
                regionY + extension.y * trueTileSize,
                extension.region.width * trueTileSize,
                extension.region.height * trueTileSize
            );
            this.ctx.restore();
        });
        this.ctx.restore();
        return [
            xOffset,
            yOffset,
            this.viewSize.width * trueTileSize,
            this.viewSize.height * trueTileSize,
            trueTileSize
        ];
    }
    /** Queue centered text at world coordinates; size is measured in tiles. */
    drawText(text, x, y, color = "white", size = 0.2, outlineColor = null) {
        const transform = this.ctx.getTransform();
        this.textRenderQueue.push({
            text: String(text),
            x: transform.a * x + transform.c * y + transform.e,
            y: transform.b * x + transform.d * y + transform.f,
            color,
            size,
            outlineColor
        });
    }
    drawTextLayer(ctx) {
        if (this.textRenderQueue.length === 0) return;

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.textRenderQueue.forEach(({ text, x, y, color, size, outlineColor }) => {
            const fontSize = size * this.trueTileSize;
            ctx.font = `${fontSize}px Pixelify Sans`;
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            ctx.fillStyle = color;
            if (outlineColor) {
                ctx.lineWidth = 0.03 * this.trueTileSize;
                ctx.strokeStyle = outlineColor;
                ctx.strokeText(text, x, y);
            }
            ctx.fillText(text, x, y);
        });
        ctx.restore();
        this.textRenderQueue.length = 0;
    }
    draw(ctx) {
        this.textRenderQueue.length = 0;
        ctx.fillStyle = "black";    
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        const { xOffset, yOffset, trueTileSize } = this.getBaseCamera();
        this.trueTileSize = trueTileSize;
        this.Camera.push(ctx, {
            cameraX: xOffset,
            cameraY: yOffset,
            trueTileSize: trueTileSize,
            regionWidth: this.viewSize.width*trueTileSize,
            regionHeight: this.viewSize.height*trueTileSize
        })
        // draw goober world background if we're in level 101
        if (this.level === 101) {
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            const gooberImg = this.images["gooberworld"];
            const worldX = xOffset + 6 * trueTileSize;
            const worldY = yOffset + -0.5 * trueTileSize;
            const worldW = 10 * trueTileSize;
            const worldH = 10 * trueTileSize;
            ctx.translate(worldX + worldW/2, worldY + worldH/2);
            ctx.rotate(Math.PI)// upside down? (light side of planet)
            ctx.drawImage(
                gooberImg,
                0, 0,
                gooberImg.width, gooberImg.height,
                -worldW/2, -worldH/2,
                worldW, worldH
            );

            ctx.restore();
        }
        if (this.level === 102) {
            ctx.save();

            const gooberImg = this.images["gooberworld"];
            const worldX = xOffset + 6 * trueTileSize;
            const worldY = yOffset + -1 * trueTileSize;
            const worldW = 10 * trueTileSize;
            const worldH = 10 * trueTileSize;
            ctx.imageSmoothingEnabled = false;

            ctx.drawImage(
                gooberImg,
                0, 0,
                gooberImg.width, gooberImg.height,
                worldX, worldY,
                worldW, worldH
            );

            ctx.restore();
        }
        // if 103, draw rainbow roads
        if (this.level === 103) {
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            const rainbowRoads = this.images["rainbowroads"];
            const center = {
                x: xOffset + 10 * trueTileSize,
                y: yOffset + 6 * trueTileSize
            };
            const scale = 0.25;
            const height = 10 * trueTileSize * scale;
            const width = height * rainbowRoads.width / rainbowRoads.height;

            ctx.translate(center.x, center.y);
            ctx.drawImage(
                rainbowRoads,
                0, 0,
                rainbowRoads.width, rainbowRoads.height,
                -width / 2, -height / 2,
                width, height
            );

            ctx.restore();
        }

        const regionX = xOffset - this.cameraOffset.x * trueTileSize;
        const regionY = yOffset - this.cameraOffset.y * trueTileSize;
        ctx.save();
        ctx.beginPath();
        ctx.rect(
            xOffset,
            yOffset,
            this.viewSize.width * trueTileSize,
            this.viewSize.height * trueTileSize
        );
        ctx.clip();

        this.tilemap.drawRegion(
            ctx,
            this.baseRegion,
            regionX,
            regionY,
            this.baseRegion.width * trueTileSize,
            this.baseRegion.height * trueTileSize
        );
        this.extensionRegions.forEach(extension => {
            ctx.save();
            ctx.globalAlpha = this.getExtensionOpacity(extension);
            this.tilemap.drawRegion(
                ctx,
                extension.region,
                regionX + extension.x * trueTileSize,
                regionY + extension.y * trueTileSize,
                extension.region.width * trueTileSize,
                extension.region.height * trueTileSize
            );
            ctx.restore();
        });

        // draw entities and players
        ctx.save();
            ctx.translate(regionX, regionY);
            ctx.scale(trueTileSize, trueTileSize);
            Object.values(this.phones).forEach(phone => phone.draw(ctx, this.images));
            Object.values(this.players).forEach(player => player.draw(ctx, this.images));
            Object.values(this.entities).forEach(entity => entity.draw(ctx, this.images));
            this.ParticleManager.draw(ctx);
            if(window.showHitboxes){
                // show ememy attack hitboxes
                Object.values(this.entities).concat(Object.values(this.phones)).forEach(entity => {
                    if(entity.attackHitbox) {
                        ctx.fillStyle = "#FFA50033";
                        if(entity.attackHitbox.shape === "circle"){
                            ctx.strokeStyle = "orange";
                            ctx.lineWidth = 0.05;
                            ctx.beginPath();
                            ctx.arc(entity.attackHitbox.x, entity.attackHitbox.y, entity.attackHitbox.r, 0, 2 * Math.PI);
                            ctx.fill();
                            ctx.stroke();
                        }else{
                            ctx.strokeStyle = "orange";
                            ctx.lineWidth = 0.05;
                            const rect = entity.attackHitbox;
                            ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
                            ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
                        }
                        const positionX = Number.isFinite(entity.x) ? entity.x : entity.data?.x;
                        const positionY = Number.isFinite(entity.y) ? entity.y : entity.data?.y;
                        if (Number.isFinite(positionX) && Number.isFinite(positionY)) {
                            const hitbox = entity.attackHitbox;
                            const labelX = hitbox.shape === "circle" ? hitbox.x : hitbox.x + hitbox.w / 2;
                            const labelY = hitbox.shape === "circle" ? hitbox.y + hitbox.r : hitbox.y + hitbox.h;
                            this.drawText(
                                `(${positionX.toFixed(2)}, ${positionY.toFixed(2)})`,
                                labelX,
                                labelY + 0.08,
                                "white",
                                0.2,
                                "black"
                            );
                        }
                    }
                    if(entity.path){
                        ctx.strokeStyle = "purple";
                        ctx.lineWidth = 0.05;
                        ctx.beginPath();
                        ctx.moveTo(entity.x+0.5, entity.y+0.5);
                        entity.path.forEach(point => {
                            ctx.lineTo(point.x+0.5, point.y+0.5);
                        });
                        ctx.stroke();
                        // show arrow for direction
                        ctx.strokeStyle = "orange";
                        ctx.lineWidth = 0.07;
                        const target = entity.path[entity.nextPoint];
                        const dx = target.x - entity.x;
                        const dy = target.y - entity.y;
                        const angle = Math.atan2(dy, dx);
                        ctx.beginPath();
                        ctx.moveTo(entity.x+0.5, entity.y+0.5);
                        ctx.lineTo(entity.x+0.5 + Math.cos(angle)*0.3, entity.y+0.5 + Math.sin(angle)*0.5);
                        ctx.stroke();
                        ctx.strokeStyle = "purple";
                        ctx.fillStyle = "purple";
                        // draw circle at next point
                        ctx.beginPath();
                        ctx.arc(target.x+0.5, target.y+0.5, 0.1, 0, 2 * Math.PI);
                        ctx.fill();
                    }
                });
                // show wire hitboxes
                Object.values(this.entities).forEach(entity => {
                    if(entity.type && entity.type === "wire"){
                        ctx.strokeStyle = "blue";
                        ctx.lineWidth = 0.05;
                        entity.hitboxes.forEach(hitbox => {
                            if(hitbox.shape === "circle"){
                                ctx.beginPath();
                                ctx.arc(hitbox.x+0.5, hitbox.y+0.5, hitbox.radius, 0, 2 * Math.PI);
                                ctx.stroke();
                                this.drawText(
                                    `(${hitbox.x.toFixed(2)}, ${hitbox.y.toFixed(2)})`,
                                    hitbox.x + 0.5,
                                    hitbox.y + hitbox.radius + 0.08,
                                    "white",
                                    0.2,
                                    "black"
                                );
                            } else {
                                ctx.strokeRect(hitbox.x, hitbox.y, hitbox.w, hitbox.h);
                            }
                        });
                    }
                });

                // show player hitboxes
                ctx.strokeStyle = "green";
                ctx.lineWidth = 0.05;
                Object.values(this.players).forEach(player => {
                    if(player.charge >= 1) ctx.strokeStyle = "cyan";
                    else ctx.strokeStyle = "green";
                    const hitbox = player.getHitbox();
                    const buffer = player.buffer; // 'roundness in pixels'
                    ctx.beginPath();
                    ctx.roundRect(
                        hitbox.x,
                        hitbox.y,
                        hitbox.w,
                        hitbox.h,
                        buffer
                    );
                    ctx.stroke();
                    // also stroke a circle for distance-based collisions
                    ctx.beginPath();
                    ctx.arc(player.x+0.5, player.y+0.5, 0.5, 0, 2 * Math.PI);
                    ctx.stroke();
                    this.drawText(
                        `(${player.x.toFixed(2)}, ${player.y.toFixed(2)})`,
                        player.x + 0.5,
                        player.y + 1.08,
                        "white",
                        0.2,
                        "black"
                    );
                });
                ctx.strokeStyle = "red";
                ctx.lineWidth = 0.05;
                this.collisions.forEach(rect => {
                    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
                });
            }
        ctx.restore();
        
            
        if (!window.showHitboxes) {
            this.tilemap.drawRegion(
                ctx,
                this.overlayRegion,
                regionX,
                regionY,
                this.overlayRegion.width * trueTileSize,
                this.overlayRegion.height * trueTileSize
            );
            this.extensionRegions.forEach(extension => {
                ctx.save();
                ctx.globalAlpha = this.getExtensionOpacity(extension);
                this.tilemap.drawRegion(
                    ctx,
                    extension.overlayRegion,
                    regionX + extension.x * trueTileSize,
                    regionY + extension.y * trueTileSize,
                    extension.region.width * trueTileSize,
                    extension.region.height * trueTileSize
                );
                ctx.restore();
            });
        }
        this.lighting.draw(
            ctx,
            regionX - this.extensionPadding.left * trueTileSize,
            regionY - this.extensionPadding.top * trueTileSize,
            trueTileSize
        );
        this.drawTextLayer(ctx);
        ctx.restore();
        this.Camera.pop(ctx);
        this.Camera.push(ctx);
        this.Camera.pop(ctx);
    }
    update(){ 
        const flightMode = window.flightMode === true;
        // debug commands
        // instant level switch
        if (window.switchLevel){
            queueMicrotask(() => {
                this.switchLevel(window.switchLevel[0]??1, window.switchLevel[0]??1, window.switchLevel[1]??"world1", true);
                window.switchLevel = null;
            });
        }
        if (this.hoardMode && !flightMode){
            // teleport random player to player1
            const now = performance.now();
            if (now - this.lastHoardTeleport > 100) {
                this.lastHoardTeleport = now;
                const player1 = this.players[0];
                const otherPlayers = Object.values(this.players).filter(p => p !== player1);
                if (otherPlayers.length > 0) {
                    const randomPlayer = otherPlayers[Math.floor(Math.random() * otherPlayers.length)];
                    randomPlayer.x = player1.x+(Math.random()-0.5)*1/16;
                    randomPlayer.y = player1.y+(Math.random()-0.5)*1/16;
                }
            }
            // if player1 is in a tile region teleport them to the starting position
            const player1 = this.players[0];
            // tilemap does not make a method to check for a tile - use getCollisions() to get each collision rect, then check center point
            const player1Center = { x: player1.x + 0.5, y: player1.y + 0.5 };
            const collisions = this.getCollisions(this.region);
            let inCollision = false;
            collisions.forEach(rect => {
                if (player1Center.x > rect.x && player1Center.x < rect.x + rect.w &&
                    player1Center.y > rect.y && player1Center.y < rect.y + rect.h) {
                    inCollision = true;
                }
            });
            if (inCollision){
                //player1.x = this.levelData[this.level].playerX;
                //player1.y = this.levelData[this.level].playerY;
                console.log("teleporting player1 to starting position", player1.x, player1.y);
            }
        }
        // displays all levels
        if (window.displayLevels){
            // display all levels available in level data as a grid in the console, with current level highlighted
            console.log("Available levels:");
            const levelNumbers = Object.keys(this.levelData).map(num => parseInt(num));
            const maxLevel = Math.max(...levelNumbers);
            let output = "";
            for (let i = 1; i <= maxLevel; i++) {
                if (this.levelData[i] && this.levelData[i].world) {
                    output += "\n";
                    output += `${this.levelData[i].world}`.toWellFormed().padStart(6) + "\n";
                }
                if (i === this.level) {
                    output += `[${i}] `.padStart(6);
                } else if (levelNumbers.includes(i)) {
                    output += `${i} `.padStart(6);
                } else {
                    output += `- `.padStart(6);
                }
            }
            console.log(output);
            window.displayLevels = undefined;
        }
        // show all debug commands
        if (window.debug){
            console.log("All debug commands");
            console.log("- window.switchLevel = [levelNum, loadWorld?]  | Goes to specified level");
            console.log("- window.displayLevels = true  | Displays all levels in console");
            console.log("- window.testCamera = 1  | test phone transition effect");
            console.log("- window.showHitboxes = true/false  | toggle hitbox display");
            console.log("- window.flightMode = true/false  | fly freely through levels");
            window.debug = undefined;
        }
        


        if (this.ignorePlayerCollisionUntilSeparated && !this.hasOverlappingPlayers()) {
            this.ignorePlayerCollisionUntilSeparated = false;
        }
        this.ParticleManager.update();
        if(!this.hoardMode) Object.values(this.players).forEach(player => player.update());
        else {
            // update all players, but player1 last
            for (let i = 1; i < Object.keys(this.players).length; i++) {
                this.players[i].update();
            }
            this.players[0].update();
        }
        this.updateExtensionCamera();
        if (this.mobileAbilityButton) {
            const chargy = Object.values(this.players).find(player => player.name === "chargy");
            this.mobileAbilityButton.classList.toggle("hidden", !chargy || chargy.charge < 2);
        }
        if (flightMode) {
            this.lighting.enabled = false;
            this.lighting.signature = null;
        } else {
            Object.values(this.entities).forEach(entity => entity.update());
            Object.values(this.phones).forEach(phone => phone.update());
            this.lighting.update();
        }

        if (!flightMode) {
            // option 1,check all phones - if all are fully charged, start level transition
            const allCharged = Object.values(this.phones)
                .filter(e => e instanceof Phone)
                .filter(phone => phone.load === null || phone.load === undefined) // since phones with 'load' are more for secret/level-select purposes
                .every(phone => phone.charge >= phone.maxCharge);

            if (allCharged && !this.levelTransition.active) {
                this.levelTransition.active = true;
                console.log(this.phones)

                const firstPhone = this.phones["phone0"];
                queueMicrotask(() => {
                    this.startPhoneTransition(firstPhone);
                });
            }
            // option 2, if a phone has 'load', then start transition immediately on charge, and load the specified world instead of next level
            if (!this.levelTransition.active) {
                let phoneGroup = this.phones;
                phoneGroup = Object.values(phoneGroup).filter(phone => phone.load);
                Object.values(this.phones).forEach(phone => {
                    if (phone.chargeable && !phone.otherData?.multi){
                        // if the phone was charged, and has a hash + saveUntil, save state to window.saver
                        if (phone.charge >= phone.maxCharge && phone.otherData?.hash && phone.otherData?.saveUntil) {
                            let savedPhones = window.saver.getData("phones") ?? {};
                            savedPhones[phone.otherData.hash] = {
                                charge: phone.charge,
                                saveUntil: phone.otherData.saveUntil
                            };
                            window.saver.setData(savedPhones, "phones");
                        }
                        if(phone.charge >= phone.maxCharge) {
                            this.levelTransition.active = true;
                            queueMicrotask(() => {
                                this.startPhoneTransition(phone);
                            });
                        }
                    }
                });
            }
        }

        // if multiple players, if they are close enough to each other, steal charge from the one with more charge to the one with less charge
        if (!flightMode) Object.values(this.players).forEach(player => {
            Object.values(this.players).forEach(otherPlayer => {
                if (player === otherPlayer) return;
                const dx = player.x - otherPlayer.x;
                const dy = player.y - otherPlayer.y;
                const dist = Math.sqrt(dx*dx + dy*dy);
                if (dist < 1 && Math.abs(player.charge - otherPlayer.charge) > 0.1 && performance.now() - this.lastChargeSteal > this.chargeStealCooldown) {
                    this.lastChargeSteal = performance.now();
                    const chargeDiff = player.charge - otherPlayer.charge;
                    const transferAmount = chargeDiff; // transfer 10% of the difference
                    player.charge -= transferAmount;
                    otherPlayer.charge += transferAmount;
                }
            });
        });

        if(this.bgParticles < 100 && performance.now() - this.lastBgParticle > this.bgParticleCooldown){
            this.lastBgParticle = performance.now();
            this.ParticleManager.spawnAt(
                this.regionBounds.left + Math.random() * this.region.width,
                this.regionBounds.top + Math.random() * this.region.height,
                {
                    speed: 0.001,
                    count: 1,
                    colors: ["#00000022", "#FFFFFF08"],
                    size: 1/4,
                    life: 20000,
                    fadeTimeStart: 1000,
                    fadeTimeEnd: 1000,
                    accelY: 1,
                    accelX: 1,
                    onEnd: () => {
                        this.bgParticles--;
                    }
                }
            );
            this.bgParticles++;
        }

        // update handlers
        if (!flightMode) Object.values(this.updateHandlers).forEach(handler => handler());

        // Camera test
        if (!window.testCamera) return; // only run if testCamera is set to true (for testing purposes, so we can easily turn it on and off without deleting code)
        // Test particle effect
        if(window.testCamera === 1) window.testCamera = 0; // so no spamming in console
    }
    getWorldExtensionOffsets(worldName) {
        let currentWorld = null;
        const worldOffsets = { x: 0, y: 0 };
        for (const [levelNum, levelData] of Object.entries(this.levelData)) {
            currentWorld = levelData.world ?? currentWorld;
            if (currentWorld !== worldName) continue;
            const levelOffsets = { x: 0, y: 0 };
            (levelData.extensions ?? []).forEach(extension => {
                if (extension.edge !== "left" && extension.edge !== "top") return;
                if (!Number.isInteger(extension.size) || extension.size <= 0) {
                    throw new Error(`Invalid ${extension.edge} extension in level ${levelNum}`);
                }
                levelOffsets[extension.edge === "left" ? "x" : "y"] += extension.size;
            });
            const origin = levelData.origin ?? [0, 0];
            worldOffsets.x = Math.max(worldOffsets.x, levelOffsets.x - origin[0]);
            worldOffsets.y = Math.max(worldOffsets.y, levelOffsets.y - origin[1]);
        }
        return worldOffsets;
    }
    async switchLevel(levelNum, goto=null, load=null, instant=false) {
        const prevLevel = this.level;
        this.level = levelNum;
        if (goto) this.level = goto;
        if (load){
            this.world = load;
            // reset tilemap
            this.tilemap = new Tilemap();
            await this.tilemap.preload(
                await fetch(this.data["tilesets-tmx"].replace(/#/g, load)).then(res => res.text()),
                await fetch(this.data["tilesets-image"].replace(/#/g, load)).then(res => res.blob())
            )
            if (load === "world1" && this.musicMan.currentTrack !== "world1") {
                // if we're loading world1, also reset the music to world1's soundtrack, in case we were in the factory world before
                this.musicMan.fadeTo("world1", 500, 0.3);
            } 
            if (load === "factory" && this.musicMan.currentTrack !== "factory"){
                this.musicMan.fadeTo("factory", 500, 0.3);
            }
            if (load === "spacestation" && this.musicMan.currentTrack !== "spacestation"){
                this.musicMan.fadeTo("spacestation", 500, 0.3);
            }
            if (load === "lavaworld" && this.musicMan.currentTrack !== "lavaworld"){
                this.musicMan.fadeTo("lavaworld", 500, 0.3);
            }
            if (load === "jungle" && this.musicMan.currentTrack !== "jungle"){
                this.musicMan.fadeTo("jungle", 500, 0.3);
            }
        }
        // if previous level has a postMessage key, play the message after completing the level
        if (this.levelData[prevLevel]?.postMessage && !instant) {
            await this.texting.playMessage(this.levelData[prevLevel].postMessage);
        }
        // if a level has a 'message' key, play the message
        if (this.levelData[this.level]?.message) {
            await this.texting.playMessage(this.levelData[this.level].message);
        }
        this.buttonState = 0; // reset button state on level switch
        this.rasterizeCanvas()
        if (!this.levelData[this.level]) {
            console.error(`Level ${this.level} not found in level data!`);
            this.level = 1;
            return;
        }
        // reset phones saved if we reach their saveUntil level
        const savedPhones = window.saver.getData("phones") ?? {};
        for (let phoneKey in savedPhones) {
            const phoneData = savedPhones[phoneKey];
            if (phoneData.saveUntil) {
                phoneData.saveUntil.forEach(saveLevel => {
                    if (this.level === saveLevel) {
                        delete savedPhones[phoneKey];
                    }
                });
            }
        }
        //window.saver.setData(savedPhones, "phones");
        // update text
        document.getElementById("Label").innerText = this.levelData[this.level]["text"];

        document.getElementById("Label").style.color = this.levelData[this.level].labelColor ?? "#000000AA";
        const nextX = this.levelData[this.level].origin[0];
        const nextY = this.levelData[this.level].origin[1];
        const nextW = this.levelData[this.level].size[0];
        const nextH = this.levelData[this.level].size[1];
        const extensions = this.levelData[this.level].extensions ?? [];
        const mapOffset = this.getWorldExtensionOffsets(this.world);
        const extensionPadding = { left: 0, right: 0, top: 0, bottom: 0 };
        extensions.forEach(extension => {
            if (!["left", "right", "top", "bottom"].includes(extension.edge) ||
                !Number.isInteger(extension.size) || extension.size <= 0) {
                throw new Error(`Invalid extension in level ${this.level}`);
            }
            extensionPadding[extension.edge] += extension.size;
        });
        this.extensionPadding = extensionPadding;
        this.viewSize = { width: nextW, height: nextH };
        this.regionBounds = {
            left: -extensionPadding.left,
            top: -extensionPadding.top,
            right: nextW + extensionPadding.right,
            bottom: nextH + extensionPadding.bottom
        };
        this.cameraOffset = { x: 0, y: 0 };
        this.cameraExtensionState = { x: null, y: null };
        this.pendingCameraExtensionState = { x: null, y: null };
        this.cameraExtensionStateSince = { x: null, y: null };
        this.cameraPeekingBottom = false;
        this.pendingCameraPeekingBottom = false;
        this.cameraPeekingBottomSince = null;
        const mapOriginX = nextX + mapOffset.x;
        const mapOriginY = nextY + mapOffset.y;
        const expandedOrigin = [mapOriginX - extensionPadding.left, mapOriginY - extensionPadding.top];
        const expandedSize = [
            nextW + extensionPadding.left + extensionPadding.right,
            nextH + extensionPadding.top + extensionPadding.bottom
        ];
        this.region = this.tilemap.pushRegion(
            expandedOrigin,
            expandedSize,
            16,
            ['bg', 'bgdecor', 'blocks'],
            true,
            false
        );
        this.baseRegion = this.tilemap.pushRegion(
            [mapOriginX, mapOriginY],
            [nextW, nextH],
            16,
            ['bg', 'bgdecor', 'blocks'],
            false,
            true
        );
        this.overlayRegion = this.tilemap.pushRegion(
            [mapOriginX, mapOriginY],
            [nextW, nextH],
            16,
            ['blocks', 'blockDecor'],
            false,
            true
        );
        const consumed = { left: 0, right: 0, top: 0, bottom: 0 };
        this.extensionRegions = extensions.map(extension => {
            const { edge, size } = extension;
            let sourceOrigin;
            let regionOrigin;
            let regionSize;
            let depth;
            if (edge === "top") {
                depth = consumed.top;
                sourceOrigin = [mapOriginX - extensionPadding.left, mapOriginY - depth - size];
                regionOrigin = [-extensionPadding.left, -depth - size];
                regionSize = [nextW + extensionPadding.left + extensionPadding.right, size];
                consumed.top += size;
            } else if (edge === "bottom") {
                depth = consumed.bottom;
                sourceOrigin = [mapOriginX - extensionPadding.left, mapOriginY + nextH + depth];
                regionOrigin = [-extensionPadding.left, nextH + depth];
                regionSize = [nextW + extensionPadding.left + extensionPadding.right, size];
                consumed.bottom += size;
            } else if (edge === "left") {
                depth = consumed.left;
                sourceOrigin = [mapOriginX - depth - size, mapOriginY];
                regionOrigin = [-depth - size, 0];
                regionSize = [size, nextH];
                consumed.left += size;
            } else {
                depth = consumed.right;
                sourceOrigin = [mapOriginX + nextW + depth, mapOriginY];
                regionOrigin = [nextW + depth, 0];
                regionSize = [size, nextH];
                consumed.right += size;
            }
            return {
                edge,
                size,
                depth,
                x: regionOrigin[0],
                y: regionOrigin[1],
                region: this.tilemap.pushRegion(
                    sourceOrigin,
                    regionSize,
                    16,
                    ['bg', 'bgdecor', 'blocks'],
                    false,
                    true
                ),
                overlayRegion: this.tilemap.pushRegion(
                    sourceOrigin,
                    regionSize,
                    16,
                    ['blocks', 'blockDecor'],
                    false,
                    true
                )
            };
        });
        this.playerStart = {
            x: this.levelData[this.level].playerX,
            y: this.levelData[this.level].playerY
        };
        this.syncPlayersFromSettings();
        Object.values(this.players).forEach(player => {
            player.x = this.playerStart.x;
            player.y = this.playerStart.y;
            player.charge = this.levelData[this.level].startingCharge;
            player.charging = false;
            player.chargeCallback = ()=>{};
            player.chargeParticles = [];
            player.inWire = false;
            player.wireHash = null;
            player.wireHitbox = null;
        });
        this.ignorePlayerCollisionUntilSeparated =
            !this.hoardMode && Object.keys(this.players).length === 2 && this.hasOverlappingPlayers();
        this.entities = {};
        this.phones = {};
        // create phones based on level data
        // add to entities so they get drawn and updated
        this.levelData[this.level].phones.forEach((phoneData, index) => {
            this.phones[`phone${index}`] = new Phone(this, phoneData.x, phoneData.y, 1, 1, phoneData.maxCharge, phoneData.goto ?? this.level+1, phoneData.load ?? null, {hash:phoneData.hash ?? null, saveUntil:phoneData.saveUntil ?? null, multi: phoneData.multi ?? false});
        });
        // create enemies based on level data
        if(this.levelData[this.level].enemies){
            const savedTnt = window.saver.getData("tnt") ?? {};
            this.levelData[this.level].enemies.forEach((enemyData, index) => {
                const resolvedEnemyData = { ...enemyData };
                if (resolvedEnemyData.type === "rocktobot" && resolvedEnemyData.range === undefined) {
                    resolvedEnemyData.range = this.detectRocktobotRange(resolvedEnemyData);
                }
                if ((resolvedEnemyData.type === "grassgoober" || resolvedEnemyData.type === "roboGoober") &&
                    resolvedEnemyData.path === undefined) {
                    resolvedEnemyData.path = this.detectGooberPatrolPath(resolvedEnemyData);
                }
                const tntId = `${this.world}_${resolvedEnemyData.x}_${resolvedEnemyData.y}`;
                if (resolvedEnemyData.type === "tnt" && resolvedEnemyData.stayUntil !== undefined &&
                    savedTnt[tntId]?.stayUntil === resolvedEnemyData.stayUntil) {
                    if (savedTnt[tntId].blockDecor?.length) {
                        const tnt = createMonsters(resolvedEnemyData.type, this, this.images[resolvedEnemyData.type], this.spriteData[resolvedEnemyData.type], resolvedEnemyData);
                        tnt.clearBlockDecor();
                    }
                    return;
                }
                this.entities[`enemy${index}`] = createMonsters(resolvedEnemyData.type, this, this.images[resolvedEnemyData.type], this.spriteData[resolvedEnemyData.type], resolvedEnemyData);
                this.entities[`enemy${index}`].onDeath = () => {
                    delete this.entities[`enemy${index}`];
                    this.updateCollisions();
                };
            });
        }
        // Spawn points
        if (this.levelData[this.level].connectedTo){
            for (let level of this.levelData[this.level].connectedTo){
                console.log(level)
                this.entities[`spawn${level}`] = createMonsters("spawn", this, this.images["spawn"], this.spriteData["spawn"], {"x":this.levelData[level].playerX, "y":this.levelData[level].playerY, "level": level, "connectedTo": this.levelData[level].connectedTo ?? [level]})
            }
        } else {
            this.entities[`spawn`] = createMonsters("spawn", this, this.images["spawn"], this.spriteData["spawn"], {"x":this.playerStart.x, "y":this.playerStart.y, "level":this.level})
        }
        // batteries
        if(this.levelData[this.level].batteries) {
            this.levelData[this.level].batteries.forEach((batteryData, index) => {
                this.entities[`battery${index}`] = new Battery(this, batteryData.x, batteryData.y, 1, 1, batteryData.amount ?? 1);
            });
        }
        const fireflyDensity = this.levelData[this.level].lighting?.fireflyDensity ?? 0;
        generateFireflySpawns(this, fireflyDensity).forEach((fireflyData, index) => {
            this.entities[`firefly${index}`] = createMonsters("firefly", this, null, null, fireflyData);
        });
        this.updateCollisions();

        // if a level has a miniMessage key, play the message when the player gets close to the specified coordinates
        if (this.levelData[this.level]?.miniMessage) {
            console.log("Setting up mini message with key '" + this.levelData[this.level].miniMessage.message + "'");
            const miniMessage = this.levelData[this.level].miniMessage;
            const checkProximity = async () => {
                for (let playerId in this.players) {
                    const player = this.players[playerId];
                    const dx = player.x - miniMessage.x;
                    const dy = player.y - miniMessage.y;
                    const dist = Math.sqrt(dx*dx + dy*dy);
                    if (dist < miniMessage.radius) {
                        // set gap to 0.2 to condense message
                        const messageDiv = document.getElementById("message");
                        messageDiv.setAttribute("style", "gap: 0.1em;");
                        console.log(`Playing mini message with key '${miniMessage.message}'`);
                        await this.texting.playMessage(miniMessage.message);
                        // remove this event listener after triggering the message, so it doesn't spam
                        delete this.updateHandlers[`miniMessage${miniMessage.message}`];
                        messageDiv.setAttribute("style", "gap: 1em;");
                    }
                }
            };
            this.updateHandlers[`miniMessage${miniMessage.message}`] = checkProximity;
        }
        
    }
    addCameraKeyframes(){

    }
    async startPhoneTransition(phone) {
        if (this.world !== "spacestation" && !phone.load && phone.goto !== this.level) {
            const completedLevels = window.saver.getData("completedLevels") ?? {};
            completedLevels[this.world] ??= {};
            completedLevels[this.world][this.level] = true;
            window.saver.setData(completedLevels, "completedLevels");
            const savedTnt = window.saver.getData("tnt") ?? {};
            for (const id in savedTnt) {
                const tntData = savedTnt[id];
                if (tntData.stayUntil !== this.level) continue;
                if (tntData.world === this.world) {
                    const layer = this.tilemap.layers.blockDecor;
                    tntData.blockDecor.forEach(({ index, tile }) => {
                        layer.tiles[index] = tile;
                    });
                }
                delete savedTnt[id];
            }
            window.saver.setData(savedTnt, "tnt");
            window.saver.save();
        }
        await this.Camera.clearKeyframes();
        this.Camera.addKeyframe("start", createKeyframe({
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
                await this.switchLevel(this.level+1, phone.goto, phone.load);
                this.Camera.playKeyframe();
                window.soundMan.play("transition", 0.5);
            }
        }));
        this.Camera.addKeyframe("phone", createKeyframe({
            "name": "phone",
            "duration":10,
            "bezier": new Bezier([{'x': 0.0, 'y': 1.0}, {'x': 1, 'y': 1}]), // starts slow then goes fast.
            "effects": new Map()
            .set("fade", getEffect("fade", "#000000FF"))
            .set("rotate", getEffect("rotate", 30))
            .set("scale", getEffect("scale", 5, 5))
            .set("pos", getEffect(
                "pos",
                phone.x - this.cameraOffset.x,
                phone.y - this.cameraOffset.y
            ))
            ,
            "onEnd": async () => {
                this.Camera.playKeyframe();
            }
        }))
        this.Camera.addKeyframe("center", createKeyframe({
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
                this.Camera.playKeyframe();
                this.levelTransition.active = false;
                window.soundMan.play("land", 0.5, 0.2);
            }
        }))
        this.Camera.addKeyframe("fadeIn", createKeyframe({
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

        this.Camera.addAnimation("start", "phone", "center", "fadeIn");
        this.Camera.playKeyframe();
        window.soundMan.play("transition", 0.5);
    }
    async shakeCamera() {
        // reset level transition in case it's already active, so we can replay the shake effect
        this.levelTransition.active = false;
        window.soundMan.play("death", 0.5);
        await this.Camera.clearKeyframes();
        this.Camera.addKeyframe("shake", createKeyframe({ // the starting keyframe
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
        this.Camera.addKeyframe("red", createKeyframe({
            "name": "red",
            "duration": 100, // 1 second duration
            "bezier": new Bezier(), // starts slow then goes fast.
            "effects": new Map()
            .set("shake", getEffect("shake", 10, 5))
            .set("fade", getEffect("fade", "#FF000066"))
            ,
        }));
        this.Camera.addAnimation("shake", "red");
        this.Camera.playKeyframe();
    }
    async shakeRocket() {
        // start preloading the cutscene
        this.CutsceneManager.preload("toSpacestation");
        // reset level transition in case it's already active, so we can replay the shake effect
        this.levelTransition.active = false;
        window.soundMan.play("rocket", 1);
        await this.Camera.clearKeyframes();
        this.Camera.addKeyframe("shake", createKeyframe({ // the starting keyframe
            "name":"shake",
            "duration":5000, // 1 second duration
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 0.104, 'y': 0.978}, {'x': 1.0, 'y': 1.0}],[{'x': 0, 'y': 1.0}, {'x': 0.494, 'y': 1}, {'x': 0.504, 'y': 0}, {'x': 1, 'y': 0}]), // starts slow then goes fast.
            "effects": new Map()
            .set("shake", getEffect("shake", 0.1, 0.2))
            ,
            "onEnd": async () => {
               this.Camera.playKeyframe(); 
            }
        }));
        this.Camera.addKeyframe("red", createKeyframe({
            "name": "red",
            "duration": 500, // 1 second duration
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 0.104, 'y': 0.978}, {'x': 1.0, 'y': 1.0}]), // starts slow then goes fast.
            "effects": new Map()
            .set("shake", getEffect("shake", 10, 5))
            .set("fade", getEffect("fade", "#00000000"))
            ,
            "onEnd": async () => {
                // play cutscene
                this.musicMan.stop();
                await this.CutsceneManager.play("toSpacestation");
                await this.switchLevel(101, null, "spacestation"); 
                window.soundMan.play("transition", 0.5); 
                this.Camera.playKeyframe(); 
            }
        }));
        this.Camera.addKeyframe("fade", createKeyframe({
            "name": "fade",
            "duration": 1000, // 1 second duration
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 0.896, 'y': 0.88}, {'x': 1.0, 'y': 1.0}]), // starts fast then goes slow.
            "effects": new Map()
            .set("shake", getEffect("shake", 0, 0))
            .set("fade", getEffect("fade", "#000000FF"))
            ,
            "onEnd": async () => {
                Object.values(this.players).forEach(player => {
                    player.visible = true;
                })
            }
        }));
        this.Camera.addKeyframe("end", createKeyframe({
            "name": "end",
            "duration": 1000, // 1 second duration
            "bezier": new Bezier([{'x': 0.0, 'y': 0.0}, {'x': 0.104, 'y': 0.978}, {'x': 1.0, 'y': 1.0}]), // starts slow then goes fast.
            "effects": new Map()
            .set("shake", getEffect("shake", 0, 0))
            .set("fade", getEffect("fade", "#00000000"))
            ,
        }));
        this.Camera.addAnimation("shake", "red", "fade", "end");
        this.Camera.playKeyframe();
    }
    updateCollisions(){
        this.collisions = [];
        // blocks
        this.tilemap.getCollisionRects(this.region, "blocks").forEach(rect => {
            rect.x -= this.extensionPadding.left;
            rect.y -= this.extensionPadding.top;
            this.collisions.push(rect);
        });
        // entities
        Object.values(this.entities).forEach(entity => {
            if(entity.hitboxes) {
                this.collisions.push(...entity.hitboxes);
            }
        });
    }
    getCollisions(){
        return [...this.collisions]
    }
}
// add ctrl+c to stop tracking player in console
let timer;
window.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.key === "c" && timer) {
        console.log("Stopped tracking player.");
        clearInterval(timer);
        timer = null;
    }
    if (e.ctrlKey && e.key === "d"){
        window.showHitboxes = !window.showHitboxes;
        window.flightMode = !window.flightMode;
    }
});
window.trackPlayer = (playery="player1")=>{
    // every 100ms, log player position, velocity, and charge
    if (!timer){
        timer = setInterval(() => {
            const player = Object.values(window.world.players).find(p => p.name === playery);

            console.table({
                x: player.x,
                y: player.y,
                vx: player.vx,
                vy: player.vy,
                charge: player.charge
            });
        }, 500);
    }else{
        clearInterval(timer);
        timer = null;
    }
}

async function preloadImageArray(obj, imagePaths) {
    const promises = Object.keys(imagePaths).map(async key => {
        const path = imagePaths[key];
        const blob = await fetch(path).then(res => res.blob());
        obj[key] = await createImageBitmap(blob);
    });
    await Promise.all(promises);
}