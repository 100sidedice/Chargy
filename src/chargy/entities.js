import GrassGoober from "./entities/grassGoober.js";
import Brunk from "./entities/brunk.js";
import Wire from "./entities/wire.js";
import Oneway from "./entities/oneway.js";
import RoboGoober from "./entities/roboGoober.js";
import Rocktobot from "./entities/rocktobot.js";
import Button from "./entities/button.js";
import GooberWorld from "./entities/gooberworld.js";
import Rocket from "./entities/rocket.js";
import ChargePanel from "./entities/chargePanels.js";
import Lava from "./entities/lava.js";
import Glass from "./entities/glass.js";
import Spring from "./entities/spring.js";
import TNT from "./entities/tnt.js";
import Firefly from "./entities/firefly.js";
import DummyPhone from "./entities/dummyPhone.js";
import Spawn from "./entities/spawn.js"
import Battery from "./entities/battery.js";
import Disk from "./entities/disk.js";
import Ice from "./entities/ice.js";
import Pump from "./entities/pump.js";
import Barrier from "./entities/barrier.js"
import Teleporter from "./entities/teleporter.js"

export default function createEntity(type, world, img=null, spriteData=null, entityData=null){
    switch(type){
        case "grassgoober": return new GrassGoober(world, img, spriteData, entityData);
        case "roboGoober": return new RoboGoober(world, img, spriteData, entityData);
        case "brunk": return new Brunk(world, img, spriteData, entityData);
        case "wire": return new Wire(world, spriteData, entityData);
        case "chargePanel": return new ChargePanel(world, spriteData, entityData);
        case "lava": return new Lava(world, entityData);
        case "oneway": return new Oneway(world, img, spriteData, entityData);
        case "button": return new Button(world, img, spriteData, entityData);
        case "gooberworld": return new GooberWorld(world, img, spriteData, entityData);
        case "rocket": return new Rocket(world, img, spriteData, entityData);
        case "rocktobot": return new Rocktobot(world, img, spriteData, entityData);
        case "glass": return new Glass(world, entityData);
        case "spring": return new Spring(world, img, spriteData, entityData);
        case "tnt": return new TNT(world, img, spriteData, entityData);
        case "firefly": return new Firefly(entityData);
        case "dummyPhone": return new DummyPhone(world, entityData);
        case "spawn": return new Spawn(world, img, spriteData, entityData);
        case "battery": return new Battery(world, img, spriteData, entityData);
        case "ice": return new Ice(world, entityData);
        case "barrier": return new Barrier(world, entityData);
        case "disk": return new Disk(world, img, spriteData, entityData);
        case "pump": return new Pump(world, img, spriteData, entityData);
        case "teleporter": return new Teleporter(world, img, spriteData, entityData);
        default: throw new Error(`Unknown entity type: ${type}`);
    }
}