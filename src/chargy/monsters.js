import GrassGoober from "./monsters/grassGoober.js";
import Brunk from "./monsters/brunk.js";
import Wire from "./monsters/wire.js";
import Oneway from "./monsters/oneway.js";
import OnewayLocked from "./monsters/oneway_locked.js";
import RoboGoober from "./monsters/roboGoober.js";
import Rocktobot from "./monsters/rocktobot.js";
import Button from "./monsters/button.js";
import GooberWorld from "./monsters/gooberworld.js";
import Rocket from "./monsters/rocket.js";
import ChargePanel from "./monsters/chargePanels.js";
import Lava from "./monsters/lava.js";
import Glass from "./monsters/glass.js";
import Spring from "./monsters/spring.js";
import TNT from "./monsters/tnt.js";
import Firefly from "./monsters/firefly.js";
import DummyPhone from "./monsters/dummyPhone.js";
import Spawn from "./monsters/spawn.js"
import Battery from "./monsters/battery.js";
import Disk from "./monsters/disk.js";
import Ice from "./monsters/ice.js";
import Pump from "./monsters/pump.js";

export default function createMonsters(type, world, img=null, spriteData=null, monsterData=null){
    switch(type){
        case "grassgoober": return new GrassGoober(world, img, spriteData, monsterData);
        case "roboGoober": return new RoboGoober(world, img, spriteData, monsterData);
        case "brunk": return new Brunk(world, img, spriteData, monsterData);
        case "wire": return new Wire(world, spriteData, monsterData);
        case "chargePanel": return new ChargePanel(world, spriteData, monsterData);
        case "lava": return new Lava(world, monsterData);
        case "oneway": return new Oneway(world, img, spriteData, monsterData);
        case "oneway_locked": return new OnewayLocked(world, img, spriteData, monsterData);
        case "button": return new Button(world, img, spriteData, monsterData);
        case "gooberworld": return new GooberWorld(world, img, spriteData, monsterData);
        case "rocket": return new Rocket(world, img, spriteData, monsterData);
        case "rocktobot": return new Rocktobot(world, img, spriteData, monsterData);
        case "glass": return new Glass(world, monsterData);
        case "spring": return new Spring(world, img, spriteData, monsterData);
        case "tnt": return new TNT(world, img, spriteData, monsterData);
        case "firefly": return new Firefly(monsterData);
        case "dummyPhone": return new DummyPhone(world, monsterData);
        case "spawn": return new Spawn(world, img, spriteData, monsterData);
        case "battery": return new Battery(world, img, spriteData, monsterData);
        case "ice": return new Ice(world, monsterData);
        case "disk": return new Disk(world, img, spriteData, monsterData);
        case "pump": return new Pump(world, img, spriteData, monsterData);
        default: throw new Error(`Unknown monster type: ${type}`);
    }
}