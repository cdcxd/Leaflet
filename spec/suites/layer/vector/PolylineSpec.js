import {
	LeafletMap, LatLng, LineUtil, Polyline, Polygon, Rectangle, SVG, Canvas, Point, Bounds,
	EPSG3857, EPSG4326, SimpleCRS, ProjectedCRS, Transformation
} from 'leaflet';
import {createContainer, removeMapContainer} from '../../SpecHelper.js';

const oneDecimalMoveTo = /^M-?\d+(\.\d)? -?\d+(\.\d)?L/;

describe('Polyline', () => {
	let map, container;

	beforeEach(() => {
		container = createContainer();
		map = new LeafletMap(container, {center: [55.8, 37.6], zoom: 6});
	});

	afterEach(() => {
		removeMapContainer(map, container);
	});

	describe('#initialize', () => {
		it('doesn\'t overwrite the given latlng array', () => {
			const originalLatLngs = [
				[1, 2],
				[3, 4]
			];
			const sourceLatLngs = originalLatLngs.slice();

			const polyln = new Polyline(sourceLatLngs);

			expect(sourceLatLngs).to.eql(originalLatLngs);
			expect(polyln.getLatLngs()).to.eql(polyln._latlngs);
		});

		it('should accept a multi', () => {
			const latLngs = [
				[[1, 2], [3, 4], [5, 6]],
				[[11, 12], [13, 14], [15, 16]]
			];

			const polyln = new Polyline(latLngs);

			expect(polyln._latlngs[0]).to.eql([new LatLng([1, 2]), new LatLng([3, 4]), new LatLng([5, 6])]);
			expect(polyln._latlngs[1]).to.eql([new LatLng([11, 12]), new LatLng([13, 14]), new LatLng([15, 16])]);
			expect(polyln.getLatLngs()).to.eql(polyln._latlngs);
		});

		it('should accept an empty array', () => {
			const polyln = new Polyline([]);

			expect(polyln._latlngs).to.eql([]);
			expect(polyln.getLatLngs()).to.eql(polyln._latlngs);
		});

		it('can be added to the map when empty', () => {
			const polyln = new Polyline([]).addTo(map);
			expect(map.hasLayer(polyln)).to.be.true;
		});

	});

	describe('#isEmpty', () => {
		it('should return true for a polyline with no latlngs', () => {
			const polyln = new Polyline([]);
			expect(polyln.isEmpty()).to.be.true;
		});

		it('should return false for simple polyline', () => {
			const latLngs = [[1, 2], [3, 4]];
			const polyln = new Polyline(latLngs);
			expect(polyln.isEmpty()).to.be.false;
		});

		it('should return false for multi-polyline', () => {
			const latLngs = [
				[[1, 2], [3, 4]],
				[[11, 12], [13, 14]]
			];
			const polyln = new Polyline(latLngs);
			expect(polyln.isEmpty()).to.be.false;
		});

	});

	describe('#setLatLngs', () => {
		it('doesn\'t overwrite the given latlng array', () => {
			const originalLatLngs = [
				[1, 2],
				[3, 4]
			];
			const sourceLatLngs = originalLatLngs.slice();

			const polyln = new Polyline(sourceLatLngs);

			polyln.setLatLngs(sourceLatLngs);

			expect(sourceLatLngs).to.eql(originalLatLngs);
		});

		it('can be set a multi', () => {
			const latLngs = [
				[[1, 2], [3, 4], [5, 6]],
				[[11, 12], [13, 14], [15, 16]]
			];

			const polyln = new Polyline([]);
			polyln.setLatLngs(latLngs);

			expect(polyln._latlngs[0]).to.eql([new LatLng([1, 2]), new LatLng([3, 4]), new LatLng([5, 6])]);
			expect(polyln._latlngs[1]).to.eql([new LatLng([11, 12]), new LatLng([13, 14]), new LatLng([15, 16])]);
		});
	});

	describe('#getCenter', () => {
		it('should compute center of a big flat line on equator', () => {
			const polyln = new Polyline([[0, 0], [0, 90]]).addTo(map);
			expect(polyln.getCenter()).to.eql(new LatLng([0, 45]));
		});

		it('should compute center of a big flat line on equator with maxZoom', () => {
			map.setMaxZoom(18);
			const polyln = new Polyline([[0, 0], [0, 90]]).addTo(map);
			expect(polyln.getCenter()).to.be.nearLatLng([0, 45]);
		});

		it('should compute center of a big flat line close to the pole', () => {
			const polyln = new Polyline([[80, 0], [80, 90]]).addTo(map);
			expect(polyln.getCenter()).to.be.nearLatLng([80, 45], 1e-2);
		});

		it('should compute center of a big diagonal line', () => {
			const polyln = new Polyline([[0, 0], [80, 80]]).addTo(map);
			expect(polyln.getCenter()).to.be.nearLatLng([57.04516467328689, 40], 1);
		});

		it('should compute center of a diagonal line close to the pole', () => {
			const polyln = new Polyline([[70, 70], [84, 84]]).addTo(map);
			expect(polyln.getCenter()).to.be.nearLatLng([79.01810060159328, 77], 1);
		});

		it('should compute center of a big multiline', () => {
			const polyln = new Polyline([[10, -80], [0, 0], [0, 10], [10, 90]]).addTo(map);
			expect(polyln.getCenter()).to.be.nearLatLng([0, 5], 1);
		});

		it('should compute center of a small flat line', () => {
			const polyln = new Polyline([[0, 0], [0, 0.090]]).addTo(map);
			map.setZoom(0);  // Make the line disappear in screen;
			expect(polyln.getCenter()).to.be.nearLatLng([0, 0.045]);
		});

		it('throws error if not yet added to map', () => {
			expect(() => {
				const poly = new Polyline([[0, 0], [0, 0.090]]);
				poly.getCenter();
			}).to.throw('Must add layer to map before using getCenter()');
		});

		it('should compute same center for low and high zoom', () => {
			const layer = new Polyline([[10, -80], [0, 0], [0, 10], [10, 90]]).addTo(map);
			map.setZoom(0);
			const center = layer.getCenter();
			map.setZoom(18);
			expect(layer.getCenter()).to.be.nearLatLng(center);
		});

		it('should compute center of a zig-zag line', () => {
			const polyln = new Polyline([[0, 0], [50, 50], [30, 30], [35, 35]]).addTo(map);
			expect(polyln.getCenter()).to.be.nearLatLng([40.551864181628666, 38.36684065813897]);
		});

	});

	describe('#_defaultShape', () => {
		it('should return latlngs when flat', () => {
			const latLngs = [new LatLng([1, 2]), new LatLng([3, 4])];

			const polyln = new Polyline(latLngs);

			expect(polyln._defaultShape()).to.eql(latLngs);
		});

		it('should return first latlngs on a multi', () => {
			const latLngs = [
				[new LatLng([1, 2]), new LatLng([3, 4])],
				[new LatLng([11, 12]), new LatLng([13, 14])]
			];

			const polyln = new Polyline(latLngs);

			expect(polyln._defaultShape()).to.eql(latLngs[0]);
		});

	});

	describe('#addLatLng', () => {
		it('should add latlng to latlngs', () => {
			const latLngs = [
				[1, 2],
				[3, 4]
			];

			const polyln = new Polyline(latLngs);

			polyln.addLatLng([5, 6]);

			expect(polyln._latlngs).to.eql([new LatLng([1, 2]), new LatLng([3, 4]), new LatLng([5, 6])]);
		});

		it('should add latlng to first latlngs on a multi', () => {
			const latLngs = [
				[[1, 2], [3, 4]],
				[[11, 12], [13, 14]]
			];

			const polyln = new Polyline(latLngs);

			polyln.addLatLng([5, 6]);

			expect(polyln._latlngs[0]).to.eql([new LatLng([1, 2]), new LatLng([3, 4]), new LatLng([5, 6])]);
			expect(polyln._latlngs[1]).to.eql([new LatLng([11, 12]), new LatLng([13, 14])]);
		});

		it('should add latlng to latlngs by reference', () => {
			const latLngs = [
				[[11, 12], [13, 14]],
				[[1, 2], [3, 4]]
			];

			const polyln = new Polyline(latLngs);

			polyln.addLatLng([5, 6], polyln._latlngs[1]);

			expect(polyln._latlngs[1]).to.eql([new LatLng([1, 2]), new LatLng([3, 4]), new LatLng([5, 6])]);
			expect(polyln._latlngs[0]).to.eql([new LatLng([11, 12]), new LatLng([13, 14])]);
		});

		it('should add latlng on empty polyline', () => {
			const polyln = new Polyline([]);

			polyln.addLatLng([1, 2]);

			expect(polyln._latlngs).to.eql([new LatLng([1, 2])]);
		});
	});

	describe('#setStyle', () => {
		it('succeeds for empty Polyline already added to the map', () => {
			const style = {
				weight: 3
			};
			const polyln = new Polyline([]);

			polyln.addTo(map);
			polyln.setStyle(style);

			for (const [prop, expectedValue] of Object.entries(style)) {
				expect(polyln.options[prop]).to.equal(expectedValue);
			}
		});
	});

	describe('#distance', () => {
		it('calculates closestLayerPoint', () => {
			const p1 = map.latLngToLayerPoint([55.8, 37.6]);
			const p2 = map.latLngToLayerPoint([57.123076977278, 44.861962891635]);
			const latlngs = [[56.485503424111, 35.545556640339], [55.972522915346, 36.116845702918], [55.502459116923, 34.930322265253], [55.31534617509, 38.973291015816]]
				.map(ll => new LatLng(ll[0], ll[1]));
			const polyln = new Polyline([], {
				'noClip': true
			});
			map.addLayer(polyln);

			expect(polyln.closestLayerPoint(p1)).to.equal(null);

			polyln.setLatLngs(latlngs);
			const point = polyln.closestLayerPoint(p1);
			expect(point).not.to.equal(null);
			expect(point.distance).to.not.equal(Infinity);
			expect(point.distance).not.to.be.NaN;

			const point2 = polyln.closestLayerPoint(p2);

			expect(point.distance).to.be.lessThan(point2.distance);
		});
	});

	describe('#_project', () => {
		// the layer points of each ring as the renderer projects one point
		const expected = (layer) => {
			const out = [];
			const walk = (latlngs) => {
				if (LineUtil.isFlat(latlngs)) {
					out.push(latlngs.map(ll => layer._renderer._latLngToLayerPoint(ll)).map(p => [p.x, p.y]));
				} else {
					latlngs.forEach(walk);
				}
			};
			walk(layer._latlngs);
			return out;
		};
		const actual = layer => layer._rings.map(ring => ring.map(p => [p.x, p.y]));

		class TestCRS extends ProjectedCRS {
			static resolutions = [100, 50, 20, 10, 3];
			static transformation = new Transformation(1, 1000, -1, 2000);
			static projection = {
				bounds: new Bounds([-1000, -2000], [1000, 2000]),
				project: ({lat, lng}) => new Point(lng * 10, lat * 10),
				unproject: ({x, y}) => new LatLng(y / 10, x / 10)
			};
		}

		[['EPSG3857', EPSG3857], ['EPSG4326', EPSG4326], ['Simple', SimpleCRS], ['a projected CRS', TestCRS]].forEach(([name, crs]) => {
			it(`projects as the renderer at each zoom, ${name}`, () => {
				map.remove();
				map = new LeafletMap(container, {crs, center: [1, 1], zoom: 2, zoomSnap: 0});
				const layers = [
					new Polyline([[[55.8, 37.6], [56.1, 38.2]], [[-10, 170], [80, -179], [1, 1]], []]),
					new Polygon([[[[1, 1], [2, 3], [4, 1]], [[1.5, 1.5], [1.6, 1.6], [1.7, 1.5]]], [[[10, 10], [11, 12], [12, 10]]]]),
					new Rectangle([[1, 2], [3, 4]]),
					new Polyline([[1, 1], [3, 3]], {renderer: new Canvas()})
				].map(layer => layer.addTo(map));
				for (const zoom of [3, 0.37, 4.123456, 1, 3]) {
					map.setZoom(zoom, {animate: false});
					for (const layer of layers) {
						expect(actual(layer)).to.eql(expected(layer));
					}
				}
			});
		});

		it('projects rings inserted in place', () => {
			const polyln = new Polyline([[[55.8, 37.6], [56.1, 38.2]], [[50, 30], [51, 31]]]).addTo(map);
			polyln._latlngs.unshift([new LatLng(40, 20), new LatLng(41, 21)]);
			map.setZoom(7, {animate: false});
			expect(actual(polyln)).to.eql(expected(polyln));
		});

		it('picks up coordinates changed in place on redraw and on re-add', () => {
			const polyln = new Polyline([[55.8, 37.6], [56.1, 38.2]]).addTo(map);
			polyln._latlngs[1].lat = 57;
			polyln.redraw();
			expect(actual(polyln)).to.eql(expected(polyln));

			polyln.remove();
			polyln._latlngs[0].lng = 36;
			polyln.addTo(map);
			expect(actual(polyln)).to.eql(expected(polyln));
		});

		it('keeps no projections once removed', () => {
			const polyln = new Polyline([[55.8, 37.6], [56.1, 38.2]]).addTo(map);
			expect(polyln._projected.xy).to.have.length(4);
			polyln.remove();
			expect(polyln._projected).to.equal(undefined);
		});

		it('projects again after a projection that throws', () => {
			let throwAt;
			class Throwing extends EPSG3857 {
				static projection = {
					...EPSG3857.projection,
					project(latlng) {
						if (latlng.lat === throwAt) {
							throwAt = undefined;
							throw new Error('once');
						}
						return EPSG3857.projection.project(latlng);
					}
				};
			}
			map.remove();
			map = new LeafletMap(container, {crs: Throwing, center: [2, 2], zoom: 4});
			const polyln = new Polyline([[1, 1], [2, 2], [3, 3], [4, 4]]).addTo(map);
			throwAt = 3;
			expect(() => polyln.redraw()).to.throw('once');
			map.setZoom(5, {animate: false});
			expect(actual(polyln)).to.eql(expected(polyln));
		});

		it('survives a projection that projects the layer again', () => {
			const reenter = {layer: undefined};
			class Reentrant extends EPSG4326 {
				static projection = {
					...EPSG4326.projection,
					project(latlng) {
						if (reenter.layer && latlng.lat === 3) {
							const layer = reenter.layer;
							reenter.layer = undefined;
							layer._project();
						}
						return EPSG4326.projection.project(latlng);
					}
				};
			}
			map.remove();
			map = new LeafletMap(container, {crs: Reentrant, center: [2, 2], zoom: 4});
			const polyln = new Polyline([[[1, 1], [2, 2], [3, 3], [4, 4]], [[5, 5], [6, 6]]]).addTo(map);
			reenter.layer = polyln;
			polyln.redraw();
			expect(actual(polyln)).to.eql(expected(polyln));
			map.setZoom(6, {animate: false});
			expect(actual(polyln)).to.eql(expected(polyln));
		});

		it('moves no points of rings a subclass adds', () => {
			// a tick from each ring's first two points, from zoom 6
			class Ticked extends Polyline {
				_projectLatlngs(latlngs, result, projectedBounds) {
					super._projectLatlngs(latlngs, result, projectedBounds);
					if (LineUtil.isFlat(latlngs) && this._map.getZoom() >= 6) {
						const ring = result.at(-1);
						result.push([ring[0], ring[1]]);
					}
				}
			}
			const polyln = new Ticked([[[1, 1], [2, 2]], [[5, 5], [6, 6]]]).addTo(map);
			map.setZoom(6, {animate: false});
			map.setZoom(5, {animate: false});
			expect(actual(polyln)).to.eql(expected(polyln));
		});

		it('takes scale 1 where the CRS has no scale, as Transformation', () => {
			class NoScale extends TestCRS {
				static resolutions = [1];
			}
			map.remove();
			map = new LeafletMap(container, {crs: NoScale, center: [0, 0], zoom: 0});
			const polyln = new Polyline([[1, 1], [2, 2]]).addTo(map);
			expect(actual(polyln)).to.eql(expected(polyln));
		});
	});

	describe('SVG path', () => {
		it('keeps vertices at subpixel precision', () => {
			const polyline = new Polyline([[55.8, 37.6], [55.8, 37.61]], {renderer: new SVG()}).addTo(map);
			const [a, b] = polyline._parts[0];
			expect(b.x - a.x).to.be.within(0.1, 1); // was rounded to 0 or 1 before
			expect(polyline._path.getAttribute('d')).to.match(oneDecimalMoveTo);
		});

		it('formats coordinates with 0.1px precision', () => {
			const path = SVG.pointsToPath([[
				new Point(0, -0.04), new Point(1.25, -1.25), new Point(-123.456, 3), new Point(5e9 + 0.3, -0.06)
			]], true);
			expect(path).to.equal('M0 0L1.3 -1.2L-123.5 3L5000000000.3 -0.1z');
		});
	});
});
