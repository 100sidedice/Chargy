/**
 * Small collection of reusable canvas shape primitives.
 */
export default class SimpleShapes {
	/**
	 * Draws a circle.
	 * @param {number} x
	 * @param {number} y
	 * @param {number} r
	 * @param {?string} fillColor
	 * @param {?string} strokeColor
	 * @param {number} strokeSize
	 */
	static circle(ctx, x, y, r, fillColor = null, strokeColor = null, strokeSize = 1) {
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);

		if (fillColor) {
			ctx.fillStyle = fillColor;
			ctx.fill();
		}

		if (strokeColor) {
			ctx.strokeStyle = strokeColor;
			ctx.lineWidth = strokeSize;
			ctx.stroke();
		}
	}

	/**
	 * Draws a rectangle.
	 * @param {number} x
	 * @param {number} y
	 * @param {number} w
	 * @param {number} h
	 * @param {?string} fillColor
	 * @param {?string} strokeColor
	 * @param {number} strokeSize
	 */
	static rect(ctx, x, y, w, h, fillColor = null, strokeColor = null, strokeSize = 1) {
		if (fillColor) {
			ctx.fillStyle = fillColor;
			ctx.fillRect(x, y, w, h);
		}

		if (strokeColor) {
			ctx.strokeStyle = strokeColor;
			ctx.lineWidth = strokeSize;
			ctx.strokeRect(x, y, w, h);
		}
	}

	/**
	 * Draws a line between two points.
	 * @param {number} x1
	 * @param {number} y1
	 * @param {number} x2
	 * @param {number} y2
	 * @param {string} color
	 * @param {number} width
	 */
	static line(ctx, x1, y1, x2, y2, color = "white", width = 1) {
		ctx.strokeStyle = color;
		ctx.lineWidth = width;
		ctx.beginPath();
		ctx.moveTo(x1, y1);
		ctx.lineTo(x2, y2);
		ctx.stroke();
	}
    /**
     * Draws an entity movement path, direction arrow and next target.
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} x
     * @param {number} y
     * @param {Array<{x:number,y:number}>} points
     * @param {number} nextPoint
     */
    static path(ctx, x, y, points, nextPoint, color) {
        if (!points?.length) return;

        ctx.strokeStyle = color;
        ctx.lineWidth = 0.05;
        ctx.beginPath();
        ctx.moveTo(x + 0.5, y + 0.5);

        points.forEach(point => ctx.lineTo(point.x + 0.5, point.y + 0.5));
        ctx.stroke();

        const target = points[nextPoint];
        if (!target) return;

        const dx = target.x - x;
        const dy = target.y - y;
        const angle = Math.atan2(dy, dx);

        this.line(ctx, x + 0.5, y + 0.5, x + 0.5 + Math.cos(angle) * 0.3, y + 0.5 + Math.sin(angle) * 0.5, "orange", 0.07);
        this.circle(ctx, target.x + 0.5, target.y + 0.5, 0.1, color);
    }
    /**
     * Draws a rounded rectangle.
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} x
     * @param {number} y
     * @param {number} w
     * @param {number} h
     * @param {number} radius
     * @param {?string} fillColor
     * @param {?string} strokeColor
     * @param {number} strokeSize
     */
    static roundRect(ctx, x, y, w, h, radius, fillColor = null, strokeColor = null, strokeSize = 1) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);

        if (fillColor) {
            ctx.fillStyle = fillColor;
            ctx.fill();
        }

        if (strokeColor) {
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = strokeSize;
            ctx.stroke();
        }
    }
}
