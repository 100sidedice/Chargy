import {SimpleEntity} from "./entity.js";
export default class Lava extends SimpleEntity {
    constructor(world, data) {
        super(world, data);
        this.immunity = data.immunity ?? 1;
    }
}
