export default class Input {
    constructor() {
        // currently pressed keys (normalized)
        this.keys = new Set();
        this.autoBounce = false;
        // key => [{ action, direction }]
        this.actionmap = {};
        this.keymap = {
            "Axis1": {
                "positive": ["arrowright", "#right"],
                "negative": ["arrowleft", "#left"]
            },
            "Axis2": {
                "positive": ["arrowdown"],
                "negative": ["arrowup", "#up"]
            },
            "Axis3": {
                "positive": ["d"],
                "negative": ["a"]
            },
            "Axis4": {
                "positive": ["s"],
                "negative": ["w"]
            },
            "SoloX": {
                "positive": ["arrowright", "d", "#right"],
                "negative": ["arrowleft", "a", "#left"]
            },
            "SoloY": {
                "positive": ["arrowdown", "s"],
                "negative": ["arrowup", "w", "#up"]
            },
            "Ability": {
                "positive": [" ", "#ability"],
                "negative": []
            }
        };
        this.convertKeymap();
        this.attachEvents();
    }

    normalizeKey(key) {
        return key.toLowerCase();
    }
    isJumpKey(key) {
        return this.actionmap[key]?.some(({ action, direction }) =>
            direction === "negative" && (action === "Axis2" || action === "Axis4" || action === "SoloY")
        ) ?? false;
    }
    clearJumpInputs() {
        for (const key of this.keys) {
            if (this.isJumpKey(key)) this.keys.delete(key);
        }
    }
    cancelAutoBounceOnJump(key) {
        if (this.autoBounce && this.isJumpKey(key)) this.releaseAutoBounce();
    }
    toggleAutoBounce() {
        if (this.autoBounce) {
            this.releaseAutoBounce();
            return;
        }
        this.autoBounce = true;
        this.clearJumpInputs();
        document.getElementById("bounce")?.setAttribute("aria-pressed", "true");
    }
    convertKeymap() {
        this.actionmap = {};
        for (const action in this.keymap) {
            const bindings = this.keymap[action];
            for (const direction in bindings) {
                const keys = bindings[direction];
                keys.forEach((rawKey) => {
                    const key = this.normalizeKey(rawKey);
                    if (!this.actionmap[key]) {
                        this.actionmap[key] = [];
                    }
                    this.actionmap[key].push({
                        action,
                        direction
                    });
                });
            }
        }
    }

    attachEvents() {
        document.addEventListener("keydown", (e) => {
            const key = this.normalizeKey(e.key);

            if (!e.repeat) {
                this.keys.add(key);
                this.cancelAutoBounceOnJump(key);
            }

            // prevent scrolling for mapped keys
            if (this.actionmap[key]) {
                e.preventDefault();
            }
        });

        document.addEventListener("keyup", (e) => {
            const key = this.normalizeKey(e.key);
            this.keys.delete(key);
        });

        document.addEventListener("pointerdown", (e) => {
            const el = e.target.closest?.("#bounce");
            if (!el) return;
            this.toggleAutoBounce();
        });

        document.addEventListener("click", (e) => {
            const el = e.target.closest?.("#bounce");
            if (!el || e.detail !== 0) return;
            this.toggleAutoBounce();
        });

        // TOUCH INPUT (mobile buttons with ids)
        document.addEventListener("touchstart", (e) => {
            const el = e.target.closest?.("[id]");
            if (!el) return;

            const key = "#" + this.normalizeKey(el.id);

            if (this.actionmap[key]) {
                this.keys.add(key);
                this.cancelAutoBounceOnJump(key);
            }
        });

        document.addEventListener("touchend", (e) => {
            const el = e.target.closest?.("[id]");
            if (!el) return;

            const key = "#" + this.normalizeKey(el.id);
            this.keys.delete(key);
        });
    }

    isPressed(key) {
        return this.keys.has(this.normalizeKey(key));
    }

    getAxis(action) {
        const bindings = this.keymap[action];
        if (!bindings) return 0;

        let positive = this.autoBounce && (action === "Axis2" || action === "SoloY");
        let negative = false;

        for (const key of bindings.positive) {
            if (this.keys.has(this.normalizeKey(key))) {
                positive = true;
                break;
            }
        }

        for (const key of bindings.negative) {
            if (this.keys.has(this.normalizeKey(key))) {
                negative = true;
                break;
            }
        }

        // cancel-out logic (optional but common)
        if (positive && negative) return 0;

        if (positive) return 1;
        if (negative) return -1;

        return 0;
    }

    releaseAutoBounce() {
        this.autoBounce = false;
        document.getElementById("bounce")?.setAttribute("aria-pressed", "false");
    }

    getActionState(action) {
        const bindings = this.keymap[action];
        if (!bindings) return { positive: false, negative: false };

        let positive = false;
        let negative = false;

        for (const key of bindings.positive) {
            if (this.keys.has(this.normalizeKey(key))) {
                positive = true;
            }
        }

        for (const key of bindings.negative) {
            if (this.keys.has(this.normalizeKey(key))) {
                negative = true;
            }
        }

        return { positive, negative };
    }
}