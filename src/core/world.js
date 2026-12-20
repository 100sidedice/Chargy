import Tilemap from "../tilemaps/Tilemap.js";
import Player from "../chargy/player.js";
import Input from "../chargy/input.js";
import Phone from "../chargy/phone.js";
import {Camera} from "../camera/Camera.js";
import createMonsters from "../chargy/monsters.js";
import { generateFireflySpawns } from "../chargy/monsters/firefly.js";
import ParticleManager from "./particles.js";
import Lighting from "./lighting.js";
import musicMan from "./musicman.js";
import SFXMan from "./SFXMan.js";
import Texting from "./texting.js";
import CutsceneManager from "../camera/CutsceneManager.js";
import WaterManager from "./water.js";
import AnimationManager from "./animMan.js";

const WATER_FRAME_DURATION = 8;

export default class World {
    constructor(canvas, ctx, rasterizeCanvas){
        this.rasterizeCanvas = rasterizeCanvas;
        this.tilemap = null;
        this.tilemapReady = null;
        this.levelSwitchId = 0;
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
        this.waterLayers = [];
        this.waterFrame = 0;
        this.waterFrameTimer = 0;
        this.cameraOffset = { x: 0, y: 0 };
        this.ParticleManager = new ParticleManager();
        this.lighting = new Lighting(this);
        this.animMan = new AnimationManager(this);
        this.collisions = [];

        this.level = 1;
        this.world = "world1";
        this.buttonState = 0; // button entity state
        this.ignorePlayerCollisionUntilSeparated = false;

        this.levelTransition = {active: false};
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
        if (tileX < 0 || tileY < 0 || tileX >= this.region.width || tileY >= this.region.height) return false;
        return this.tileMask[tileY * this.region.width + tileX] === 1;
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
    /**
     * Loads game data, assets, audio, and initializes the game world.
     * @param {string} dataKey - Path to the resource configuration JSON.
     */
    async preload(dataKey) {
        const loading = document.getElementById("loading-text");
        this.mobileAbilityButton = document.getElementById("ability");
        loading.innerHTML = "Loading!!! <br> 1.Setup";
        this.level = window.saver.getData("info", "level") ?? 1;
        this.world = window.saver.getData("info", "world") ?? "world1";
        loading.innerHTML = "Loading!!! <br> Getting file paths";
        
        const data = await fetch(dataKey).then(res => res.json());
        window.saver.hook("before", "levelSave", () => {
            window.saver.setData(this.level, "info", "level");
            window.saver.setData(this.world, "info", "world");
        });

        this.data = data;
        this.CutsceneManager = new CutsceneManager(data);
        this.tilemap = new Tilemap();
        loading.innerHTML = "Loading!!! <br> Getting images and level data";

        const imagePaths = {
            phone: data.sprites.phone,
            greenphone: data.sprites.greenphone,
            purplephone: data.sprites.purplephone,
            orangephone: data.sprites.orangephone,
            overcharge: data.sprites.overcharge,
            rock: data.sprites.rock,
            ...data.sprites.players
        };
        delete imagePaths.data;

        const [, levelData, spriteData] = await Promise.all([
            preloadImageArray(this.images, imagePaths),
            fetch(data.levels).then(res => res.json()),
            fetch(data.sprites.data).then(res => res.json())
        ]);

        this.levelData = levelData;
        this.spriteData = spriteData;

        loading.innerHTML = "Loading!!! <br> Getting sprites";

        const spriteImagePaths = {};
        for (const [key, sprite] of Object.entries(this.spriteData)) {
            if (sprite.filePath) spriteImagePaths[key] = sprite.filePath;
        }
        await preloadImageArray(this.images, spriteImagePaths);

        this.input = new Input();
        this.syncPlayersFromSettings();

        if (this.hoardMode) {
            for (let i = 1; i <= 49; i++) {
                this.players[i] = new Player(this, 5, 5, 1, 1, "chargy-clone", {"x": "Axis1", "y": "Axis2"}, this.input);
            }
            Object.values(this.players).forEach(player => {
                player.gravity = 0.015;
                player.shrink = 6 / 16;
                player.buffer = 1 / 16;
            });
        }
        this.mouseX = 0;
        this.mouseY = 0;

        window.addEventListener("mousemove", e => {
            this.mouseX = e.clientX;
            this.mouseY = e.clientY;
        });

        this.Camera = new Camera(this.canvas);
        this.lastChargeSteal = performance.now();
        this.chargeStealCooldown = 500;
        this.bgParticles = 0;
        this.bgParticleCooldown = 200;
        this.lastBgParticle = performance.now();

        loading.innerHTML = "Loading!!! <br> Loading music and sound effects";
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        this.musicMan = new musicMan(data.music, audioContext);
        this.sfxMan = new SFXMan(data.sounds, audioContext);

        loading.innerHTML = "Loading!!! <br> Loading music, sound effects, and text";

        this.texting = new Texting(this);
        await Promise.all([
            this.musicMan.preload(),
            this.sfxMan.preload(),
            this.texting.preload(data.messages)
        ]);

        document.addEventListener("click", async () => {
            await this.musicMan.unlock();
        }, { once: true });

        const loadingText = document.getElementById("loading-text");
        if (loadingText) loadingText.style.display = "none";
        loading.innerHTML = "Loading!!! <br> Heading to level " + this.level + "!";
        await this.switchLevel(this.level, this.level, this.world, true);

        window.musicMan = this.musicMan;
        window.soundMan = this.sfxMan;

        window.addEventListener("resetLevel", () => {
            this.switchLevel(this.level, this.level, this.world, true);
        });

        window.addEventListener("exitLevel", () => {
            if (this.world === "world1") this.switchLevel(101, 101, "spacestation", true);
            if (this.world === "factory") this.switchLevel(102, 102, "spacestation", true);
            if (this.world === "lavaworld") this.switchLevel(103, 103, "spacestation", true);
            if (this.world === "jungle") this.switchLevel(104, 104, "spacestation", true);
            if (this.world === "river") this.switchLevel(105, 105, "spacestation", true);
            if (this.world === "spacestation") this.switchLevel(this.level, this.level, this.world, true);
        });

        this.waterManager = new WaterManager(this);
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
    updateCamera() {
        if (!this.viewSize || !this.region) return;
        const player = this.players[0] ?? Object.values(this.players)[0];
        if (!player) return;

        const targetX = player.x + player.w / 2 - this.viewSize.width / 2;
        const targetY = player.y + player.h / 2 - this.viewSize.height / 2;
        const maxX = this.regionBounds.right - this.viewSize.width;
        const maxY = this.regionBounds.bottom - this.viewSize.height;

        this.cameraOffset.x += (
            Math.max(this.regionBounds.left, Math.min(targetX, maxX)) - this.cameraOffset.x
        ) * 0.15;
        this.cameraOffset.y += (
            Math.max(this.regionBounds.top, Math.min(targetY, maxY)) - this.cameraOffset.y
        ) * 0.15;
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
        this.tilemap.drawRegion(this.ctx, { ...this.region, image: this.region.images.base }, regionX - this.extensionPadding.left * trueTileSize, regionY - this.extensionPadding.top * trueTileSize, this.region.width * trueTileSize, this.region.height * trueTileSize);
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

        this.tilemap.drawRegion(ctx, { ...this.region, image: this.region.images.base }, regionX - this.extensionPadding.left * trueTileSize, regionY - this.extensionPadding.top * trueTileSize, this.region.width * trueTileSize, this.region.height * trueTileSize);
        
        // draw entities and players
        ctx.save();
            ctx.translate(regionX, regionY);
            ctx.scale(trueTileSize, trueTileSize);
            Object.values(this.phones).forEach(phone => phone.draw(ctx, this.images));
            Object.values(this.players).forEach(player => player.draw(ctx, this.images));
            this.getEntities().forEach(entity => {if(entity.draw) entity.draw(ctx, this.images);});
            this.ParticleManager.draw(ctx);
            if(window.showHitboxes){
                // show ememy attack hitboxes
                this.getEntities().concat(Object.values(this.phones)).forEach(entity => {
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
                this.getEntities().forEach(entity => {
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
        
        const waterLayer = this.waterLayers[this.waterFrame];
        if (waterLayer) {
            this.tilemap.drawRegion(ctx, { ...this.region, image: this.region.images[waterLayer] }, regionX - this.extensionPadding.left * trueTileSize, regionY - this.extensionPadding.top * trueTileSize, this.region.width * trueTileSize, this.region.height * trueTileSize);
        }
        this.tilemap.drawRegion(ctx, { ...this.region, image: this.region.images.collision }, regionX - this.extensionPadding.left * trueTileSize, regionY - this.extensionPadding.top * trueTileSize, this.region.width * trueTileSize, this.region.height * trueTileSize);

        if (!window.showHitboxes) {
            this.tilemap.drawRegion(ctx, { ...this.region, image: this.region.images.overlay }, regionX - this.extensionPadding.left * trueTileSize, regionY - this.extensionPadding.top * trueTileSize, this.region.width * trueTileSize, this.region.height * trueTileSize);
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
        if (this.waterLayers.length > 1) {
            this.waterFrameTimer++;
            if (this.waterFrameTimer >= WATER_FRAME_DURATION) {
                this.waterFrameTimer = 0;
                this.waterFrame = (this.waterFrame + 1) % this.waterLayers.length;
            }
        }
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
        
        this.waterManager.update();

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
        this.updateCamera();
        if (this.mobileAbilityButton) {
            const chargy = Object.values(this.players).find(player => player.name === "chargy");
            this.mobileAbilityButton.classList.toggle("hidden", !chargy || chargy.charge < 2);
        }
        if (flightMode) {
            this.lighting.enabled = false;
            this.lighting.signature = null;
        } else {
            this.getEntities().forEach(entity => {if (entity.update) entity.update();});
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

                const firstPhone = this.phones["phone0"];
                queueMicrotask(() => {
                    this.animMan.startPhoneTransition(firstPhone);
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
                                this.animMan.startPhoneTransition(phone);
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
        const switchId = ++this.levelSwitchId;
        const prevLevel = this.level;
        this.level = levelNum;
        if (goto) this.level = goto;
        if (load){
            this.world = load;
            const tilemap = new Tilemap();
            this.tilemap = tilemap;
            const tilemapReady = Promise.all([
                fetch(this.data.tilesets.tmx.replace(/#/g, load)).then(res => {
                    if (!res.ok) throw new Error(`Failed to load tilemap data for "${load}": ${res.status}`);
                    return res.text();
                }),
                fetch(this.data.tilesets.image.replace(/#/g, load)).then(res => {
                    if (!res.ok) throw new Error(`Failed to load tileset image for "${load}": ${res.status}`);
                    return res.blob();
                })
            ]).then(([tmx, image]) => tilemap.preload(tmx, image));
            this.tilemapReady = tilemapReady;
            await tilemapReady;
        } else if (this.tilemapReady) {
            await this.tilemapReady;
        }
        if (switchId !== this.levelSwitchId) return;
        if (!this.tilemap?.tileset?.image || !this.tilemap.tileset.columns) {
            throw new Error(`Tilemap for world "${this.world}" is not ready before level ${this.level} region creation.`);
        }
        if (this.musicMan.current !== load) this.musicMan.fadeTo(load, 500, 0.3);
        
        
        // if previous level has a postMessage key, play the message after completing the level
        if (this.levelData[prevLevel]?.postMessage && !instant) {
            await this.texting.playMessage(this.levelData[prevLevel].postMessage);
        }
        if (switchId !== this.levelSwitchId) return;
        if (this.levelData[this.level]?.message) {
            await this.texting.playMessage(this.levelData[this.level].message);
        }
        if (switchId !== this.levelSwitchId) return;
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
        const mapOriginX = nextX + mapOffset.x;
        const mapOriginY = nextY + mapOffset.y;
        const expandedOrigin = [mapOriginX - extensionPadding.left, mapOriginY - extensionPadding.top];
        const expandedSize = [nextW + extensionPadding.left + extensionPadding.right, nextH + extensionPadding.top + extensionPadding.bottom];
        this.waterLayers = ["water1", "water2"].filter(layer => this.tilemap.layers[layer]);
        this.waterFrame = 0;
        this.waterFrameTimer = 0;
        this.levelOrigin = [mapOriginX, mapOriginY];
        this.levelSize = [nextW, nextH];
        this.region = this.tilemap.pushRegion(expandedOrigin, expandedSize, 16, ["bg", "bgdecor", "blocks", "blockDecor", ...this.waterLayers], true, false);
        this.region.images = {
            base: this.tilemap.createRegionImage(this.region, ["bg", "bgdecor"]),
            collision: this.tilemap.createRegionImage(this.region, ["blocks"]),
            overlay: this.tilemap.createRegionImage(this.region, ["blockDecor"]),
            ...Object.fromEntries(this.waterLayers.map(layer => [
                layer,
                this.tilemap.createRegionImage(this.region, [layer])
            ]))
        };
        this.tileMask = this.tilemap.getTileMask(this.region, "blocks");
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
        // create entities based on level data
        if(this.levelData[this.level].entities){
            const savedTnt = window.saver.getData("tnt") ?? {};
            this.levelData[this.level].entities.forEach((enemyData, index) => {
                const resolvedEnemyData = { ...enemyData };
                if (resolvedEnemyData.type === undefined) {
                    resolvedEnemyData.type = "battery"; // Battery is default.
                }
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
                this.entities[`spawn${level}`] = createMonsters("spawn", this, this.images["spawn"], this.spriteData["spawn"], {"x":this.levelData[level].playerX, "y":this.levelData[level].playerY, "level": level, "connectedTo": this.levelData[level].connectedTo ?? [level]})
            }
        } else {
            this.entities[`spawn`] = createMonsters("spawn", this, this.images["spawn"], this.spriteData["spawn"], {"x":this.playerStart.x, "y":this.playerStart.y, "level":this.level})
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
    getEntities(type = ""){
        const entities = Object.fromEntries(Object.entries(this.entities).filter(([key]) => !type || key.startsWith(type)));
        return this.tilemap.getEntities(this.region, entities, this.regionBounds);
    }
    updateCollisions(){
        this.collisions = this.tilemap.getCollisionRects(this.region, "blocks").map(rect => ({
            ...rect,
            x: rect.x - this.extensionPadding.left,
            y: rect.y - this.extensionPadding.top
        }));
        this.getEntities().forEach(entity => {
            if (entity.hitboxes) this.collisions.push(...entity.hitboxes);
        });
    }
    getCollisions(){
        return [...this.collisions]
    }
}
window.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.key === "d"){
        window.showHitboxes = !window.showHitboxes;
        window.flightMode = !window.flightMode;
    }
});

async function preloadImageArray(obj, imagePaths) {
    const promises = Object.keys(imagePaths).map(async key => {
        const path = imagePaths[key];
        const blob = await fetch(path).then(res => res.blob());
        obj[key] = await createImageBitmap(blob);
    });
    await Promise.all(promises);
}