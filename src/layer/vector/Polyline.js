import {Path} from './Path.js';
import * as Util from '../../core/Util.js';
import * as LineUtil from '../../geometry/LineUtil.js';
import {LatLng} from '../../geo/LatLng.js';
import {LatLngBounds} from '../../geo/LatLngBounds.js';
import {Bounds} from '../../geometry/Bounds.js';
import {Point} from '../../geometry/Point.js';
import {CRS} from '../../geo/crs/CRS.js';
import {latLngsToCoords, getFeature} from '../GeoJSONUtil.js';

/** @import {Feature, Geometry, LineString, MultiLineString} from 'geojson' */
/** @import {Defaults, InteractiveLayerEventMap, LatLngExpression, NestedCoords, PolylineDefaults, PolylineOptions} from '../../types.js' */
/** @import {LeafletMap} from '../../map/Map.js' */

/**
 * The CRS projections of a polyline's points, kept between zooms.
 * @typedef {object} ProjectedRings
 * @property {typeof CRS} crs
 * @property {Float64Array} xy projected x, y of each point, ring after ring
 * @property {(LatLng[] | undefined)[]} rings the rings projected, by index
 * @property {number[]} starts where each ring's points start in xy
 * @property {Point[][]} points the layer points made for each ring, moved on the next zoom
 */

const defaultOptions = {
	/**
	 * How much to simplify the polyline on each zoom level (Douglas–Peucker epsilon, in pixels). Higher values
	 * mean faster rendering but less accuracy; lower values mean more accuracy but slower rendering.
	 */
	smoothFactor: 0.5,

	/** Disable polyline clipping. */
	noClip: false
};

/** @typedef {typeof defaultOptions} PolylineDefaultsValues */

/**
 * A class for drawing polyline overlays on a map. Extends `Path`.
 * @example
 * ```js
 * // create a red polyline from an array of LatLng points
 * const latlngs = [
 * 	[45.51, -122.68],
 * 	[37.77, -122.43],
 * 	[34.04, -118.2]
 * ];
 *
 * const polyline = new Polyline(latlngs, {color: 'red'}).addTo(map);
 *
 * // zoom the map to the polyline
 * map.fitBounds(polyline.getBounds());
 * ```
 *
 * You can also pass a multi-dimensional array to represent a `MultiPolyline` shape:
 *
 * ```js
 * // create a red polyline from an array of arrays of LatLng points
 * const latlngs = [
 * 	[[45.51, -122.68],
 * 	 [37.77, -122.43],
 * 	 [34.04, -118.2]],
 * 	[[40.78, -73.91],
 * 	 [41.83, -87.62],
 * 	 [32.76, -96.72]]
 * ];
 * ```
 * @template {PolylineOptions} [O=PolylineOptions]
 * @template {InteractiveLayerEventMap} [E=InteractiveLayerEventMap]
 * @template {Geometry} [G=LineString | MultiLineString] the geometry `toGeoJSON` returns
 * @extends {Path<O & PolylineDefaults, E>}
 */
export class Polyline extends Path {

	static initHooks = true;

	/** @type {Defaults<PolylineOptions>} */
	static defaultOptions = defaultOptions;

	/**
	 * Instantiates a polyline object given an array of geographical points and optionally an options object. You
	 * can create a `Polyline` object with multiple separate lines (`MultiPolyline`) by passing an array of arrays
	 * of geographic points.
	 * @param {NestedCoords<LatLngExpression>} latlngs
	 * @param {NoInfer<Partial<O>>} [options]
	 */
	constructor(latlngs, options) {
		super();

		Util.setOptions(this, options);
		this._setLatLngs(latlngs);

		this.callInitHooks();
	}

	/**
	 * Returns an array of the points in the path, or nested arrays of points in case of multi-polyline.
	 * @returns {NestedCoords<LatLng>}
	 */
	getLatLngs() {
		return this._latlngs;
	}

	/**
	 * Replaces all the points in the polyline with the given array of geographical points.
	 * @param {NestedCoords<LatLngExpression>} latlngs
	 */
	setLatLngs(latlngs) {
		this._setLatLngs(latlngs);
		return this.redraw();
	}

	/** Returns `true` if the Polyline has no LatLngs. */
	isEmpty() {
		return !this._latlngs.length;
	}

	/**
	 * Returns the point closest to `p` on the Polyline, with its `distance` to `p`, or `null` when the polyline
	 * has no points on the screen.
	 * @param {Point} p
	 */
	closestLayerPoint(p) {
		p = new Point(p);
		let minDistance = Infinity,
		/** @type {Point | null} */
		minPoint = null,
		p1, p2;
		const closest = LineUtil._sqClosestPointOnSegment,
		closed = this._isClosed();

		for (const points of this._parts) {
			for (let i = closed ? 0 : 1, len = points.length; i < len; i++) {
				p1 = points[(i || len) - 1];
				p2 = points[i];

				const sqDist = closest(p, p1, p2, true);

				if (sqDist < minDistance) {
					minDistance = sqDist;
					minPoint = closest(p, p1, p2);
				}
			}
		}
		return minPoint && Object.assign(minPoint, {distance: Math.sqrt(minDistance)});
	}

	/** Returns the center ([centroid](https://en.wikipedia.org/wiki/Centroid)) of the polyline. */
	getCenter() {
		// throws error when not yet added to map as this center calculation requires projected coordinates
		if (!this._map) {
			throw new Error('Must add layer to map before using getCenter()');
		}
		return LineUtil.polylineCenter(this._defaultShape(), this._map.options.crs);
	}

	/** Returns the `LatLngBounds` of the path. */
	getBounds() {
		return this._bounds;
	}

	/**
	 * Adds a given point to the polyline. By default, adds to the first ring of the polyline
	 * in case of a multi-polyline, but can be overridden by passing a specific ring as a LatLng
	 * array (that you can earlier access with [`getLatLngs`](#polyline-getlatlngs)).
	 * @param {LatLngExpression} latlng
	 * @param {LatLng[]} [latlngs]
	 */
	addLatLng(latlng, latlngs) {
		latlngs ??= this._defaultShape();
		latlng = new LatLng(latlng);
		latlngs.push(/** @type {LatLng} */ (latlng));
		this._bounds.extend(latlng);
		return this.redraw();
	}

	/**
	 * Coordinates values are rounded with [`formatNum`](#util-formatnum) function with given
	 * `precision`. Returns a [`GeoJSON`](https://en.wikipedia.org/wiki/GeoJSON) representation
	 * of the polyline (as a GeoJSON `LineString` or `MultiLineString` Feature).
	 * @param {number | false} [precision]
	 * @returns {Feature<G>}
	 */
	toGeoJSON(precision) {
		const multi = !LineUtil.isFlat(this._latlngs);

		const coords = latLngsToCoords(this._latlngs, 0, false, precision);

		return getFeature(this, /** @type {G} */ ({
			type: `${multi ? 'Multi' : ''}LineString`,
			coordinates: coords
		}));
	}

	/** @param {NestedCoords<LatLngExpression>} latlngs */
	_setLatLngs(latlngs) {
		/** @type {LatLngBounds} */
		this._bounds = new LatLngBounds();
		/** @type {NestedCoords<LatLng>} */
		this._latlngs = this._convertLatLngs(latlngs);
	}

	/** @returns {LatLng[]} */

	_defaultShape() {
		return LineUtil.isFlat(this._latlngs) ? this._latlngs : /** @type {LatLng[]} */ (this._latlngs[0]);
	}

	// recursively convert latlngs input into actual LatLng instances; calculate bounds along the way
	/**
	 * @param {NestedCoords<LatLngExpression>} latlngs
	 * @returns {NestedCoords<LatLng>}
	 */
	_convertLatLngs(latlngs) {
		if (!LineUtil.isFlat(latlngs)) {
			return /** @type {NestedCoords<LatLng>} */ (latlngs.map(ring => this._convertLatLngs(ring)));
		}
		const result = [];
		for (let i = 0, len = latlngs.length; i < len; i++) {
			result[i] = new LatLng(latlngs[i]);
			this._bounds.extend(result[i]);
		}
		return result;
	}

	// The kept projections (see _keptProjections) are of the coordinates as they were: dropped on a redraw, which follows
	// any change of them, and on removal.
	redraw() {
		/** @type {ProjectedRings | undefined} */
		this._projected = undefined;
		return super.redraw();
	}

	/** @param {LeafletMap} map */
	onRemove(map) {
		this._projected = undefined;
		super.onRemove(map);
	}

	_project() {
		const pxBounds = new Bounds();
		/** @type {Point[][]} */
		this._rings = [];
		this._projectLatlngs(this._latlngs, this._rings, pxBounds);

		if (this._bounds.isValid() && pxBounds.isValid()) {
			/** @type {Bounds | undefined} */
			this._rawPxBounds = pxBounds;
			this._updateBounds();
		}
	}

	_updateBounds() {
		const w = this._clickTolerance(),
		p = new Point(w, w);

		if (!this._rawPxBounds) {
			return;
		}

		this._pxBounds = new Bounds([
			this._rawPxBounds.min.subtract(p),
			this._rawPxBounds.max.add(p)
		]);
	}

	// recursively turns latlngs into a set of rings with projected coordinates
	/**
	 * @param {NestedCoords<LatLng>} latlngs
	 * @param {Point[][]} result
	 * @param {Bounds} projectedBounds
	 */
	_projectLatlngs(latlngs, result, projectedBounds) {
		if (LineUtil.isFlat(latlngs)) {
			result.push(this._ringToLayerPoints(latlngs, result, projectedBounds));
		} else {
			latlngs.forEach(latlng => this._projectLatlngs(latlng, result, projectedBounds));
		}
	}

	// The layer points of a ring. The CRS's projection, the costly part, does not depend on the zoom, so the layer
	// keeps it (see _keptProjections) and a zoom only scales and offsets it.
	/**
	 * @param {LatLng[]} latlngs
	 * @param {Point[][]} result the rings projected before it
	 * @param {Bounds} projectedBounds extended with the ring's points
	 * @returns {Point[]}
	 */
	_ringToLayerPoints(latlngs, result, projectedBounds) {
		const renderer = this._renderer,
		k = result.length,
		// only the layer's own rings, not others a plugin may project
		c = result === this._rings ? this._keptProjections(latlngs, k) : undefined;
		if (!c) {
			const ring = latlngs.map(latlng => renderer._latLngToLayerPoint(latlng));
			ring.forEach(r => projectedBounds.extend(r));
			return ring;
		}

		const {xy} = c,
		t = c.crs.transformation,
		start = c.starts[k],
		len = latlngs.length,
		scale = c.crs.scale(renderer._pathZoom),
		origin = renderer._pathOrigin,
		// the points made for this ring on the last zoom are moved rather than made again: a million new points cost
		// more than projecting them
		last = c.points[k],
		reuse = last?.length === len,
		ring = reuse ? last : new Array(len);
		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

		for (let i = 0; i < len; i++) {
			const j = 2 * (start + i),
			p = reuse ? ring[i] : (ring[i] = new Point(0, 0));
			p.x = xy[j];
			p.y = xy[j + 1];
			// as crs.latLngToPoint and the renderer's offset
			t._transform(p, scale)._subtract(origin);
			const x = p.x, y = p.y;
			minX = Math.min(minX, x);
			minY = Math.min(minY, y);
			maxX = Math.max(maxX, x);
			maxY = Math.max(maxY, y);
		}
		c.points[k] = ring;
		if (len) {
			projectedBounds.extend(new Point(minX, minY));
			projectedBounds.extend(new Point(maxX, maxY));
		}
		return ring;
	}

	// The kept projections, with the k-th ring's points: kept from before if the ring at that place is the same array of
	// the same length, else projected now (and the rings after it on their turn). Undefined for a CRS with its own
	// latLngToPoint, or a ring beyond the points counted.
	/**
	 * @param {LatLng[]} latlngs
	 * @param {number} k
	 * @returns {ProjectedRings | undefined}
	 */
	_keptProjections(latlngs, k) {
		const crs = this._map.options.crs,
		len = latlngs.length;
		let c = this._projected;
		if (k === 0) {
			const n = 2 * countPoints(this._latlngs);
			if (crs.latLngToPoint !== CRS.latLngToPoint) {
				c = undefined;
			} else if (c?.crs !== crs || c.xy.length !== n) {
				// arrays of the right size: a layer of a few points shouldn't carry room for 17 rings
				const r = countRings(this._latlngs);
				c = {crs, xy: new Float64Array(n), rings: new Array(r), starts: new Array(r + 1), points: new Array(r)};
				c.starts[0] = 0;
			}
			this._projected = c;
		}
		const start = c?.starts[k];
		if (!c || start === undefined || 2 * (start + len) > c.xy.length) { return undefined; }

		if (c.rings[k] !== latlngs || c.starts[k + 1] - start !== len) {
			// recorded once projected, so that a projection that throws leaves nothing half done
			c.rings.fill(undefined, k);
			for (let i = 0; i < len; i++) {
				const p = crs.projection.project(new LatLng(latlngs[i]));
				c.xy[2 * (start + i)] = p.x;
				c.xy[2 * (start + i) + 1] = p.y;
			}
			c.rings[k] = latlngs;
			c.starts[k + 1] = start + len;
		}
		return c;
	}

	// clip polyline by renderer bounds so that we have less to render for performance
	_clipPoints() {
		const bounds = this._renderer._bounds;

		/** @type {Point[][]} */
		this._parts = [];
		if (!this._pxBounds?.intersects(bounds)) {
			return;
		}

		if (this.options.noClip) {
			this._parts = this._rings;
			return;
		}

		const parts = this._parts;
		let k = 0;

		for (const points of this._rings) {
			for (let j = 0, len = points.length; j < len - 1; j++) {
				const segment = LineUtil.clipSegment(points[j], points[j + 1], bounds, !!j);

				if (!segment) { continue; }

				parts[k] ??= [];
				parts[k].push(segment[0]);

				// if segment goes out of screen, or it's the last one, it's the end of the line part
				if ((segment[1] !== points[j + 1]) || (j === len - 2)) {
					parts[k].push(segment[1]);
					k++;
				}
			}
		}
	}

	// simplify each clipped part of the polyline for performance
	_simplifyPoints() {
		const parts = this._parts,
		tolerance = this.options.smoothFactor;

		for (let i = 0, len = parts.length; i < len; i++) {
			parts[i] = LineUtil.simplify(parts[i], tolerance);
		}
	}

	_update() {
		if (!this._map) { return; }

		this._clipPoints();
		this._simplifyPoints();
		this._updatePath();
	}

	_updatePath() {
		this._renderer._updatePoly(this);
	}

	// polygon rings also have a segment from the last point back to the first
	_isClosed() {
		return false;
	}

	// Needed by the `Canvas` renderer for interactivity
	/**
	 * @param {Point} p
	 * @param {boolean} [closed]
	 */
	_containsPoint(p, closed) {
		const w = this._clickTolerance();

		if (!this._pxBounds?.contains(p)) { return false; }

		// hit detection for polylines
		for (const part of this._parts) {
			for (let j = closed ? 0 : 1, len = part.length; j < len; j++) {
				if (LineUtil.pointToSegmentDistance(p, part[(j || len) - 1], part[j]) <= w) {
					return true;
				}
			}
		}
		return false;
	}
}

/**
 * @param {NestedCoords<LatLng>} latlngs
 * @returns {number}
 */
function countPoints(latlngs) {
	return LineUtil.isFlat(latlngs) ?
		latlngs.length :
		/** @type {NestedCoords<LatLng>[]} */ (latlngs).reduce((n, ring) => n + countPoints(ring), 0);
}

/**
 * @param {NestedCoords<LatLng>} latlngs
 * @returns {number}
 */
function countRings(latlngs) {
	return LineUtil.isFlat(latlngs) ?
		1 :
		/** @type {NestedCoords<LatLng>[]} */ (latlngs).reduce((n, ring) => n + countRings(ring), 0);
}
