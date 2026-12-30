import { mapProperties, type MapKey } from './mapService.constants';
import * as L from 'leaflet'; // for CRS (and other constants)
import { Marker } from 'leaflet'; // for CRS (and other constants)
import type { Map as LeafletMap } from 'leaflet';
import type { MapProperty, MarkerColor, MarkerIcon, Obelisk, PositionDTO } from './map.interface';
import type {
  ClientMapDTO,
  ClientPlayerDTO,
  LiveMapDTO,
  PlayerDTO,
  TribeDTO,
} from './dto/map.dto';

export class MapService {
  private ICONSIZE: number = 24;
  tribeMarkers = new Map<string, Marker>();
  playerMarkers = new Map<string, Marker>();
  private tribeLogicalPositions = new Map<string, { x: number; y: number }>();
  private playerLogicalPositions = new Map<string, { x: number; y: number }>();
  private obeliskMarkers: Marker[] = [];
  onReady?: (bounds: L.LatLngBoundsExpression) => void;
  private CustomCRS = L.extend({}, L.CRS.Simple, {
    transformation: new L.Transformation(1, 0, 1, 0),
    // override the project/unproject to flip Y if needed
    // Longitude is X and increases to the right
    // Latitude is Y and increases down
    unproject: function (point: L.Point) {
      // flip X and Y
      return new L.LatLng(point.y, point.x);
    },
  });
  mapInstance = L.map('map', {
    crs: this.CustomCRS,
    zoomControl: true,
    minZoom: 2,
    maxZoom: 8,
  }) as LeafletMap;
  private mapImage = new Image();
  mapBounds: L.LatLngBoundsExpression = [
    [-1, -1],
    [101, 101],
  ];
  private mapOverlay?: L.ImageOverlay;
  currentMapProperties: MapProperty;
  activeLayerId: string | null = null;
  private lastTribes: TribeDTO[] = [];
  private lastPlayers: (PlayerDTO | ClientPlayerDTO)[] = [];
  private tribePinColor = 'green';
  private tribePinColorExpired = 'red';
  private tribePinColorExpiredCount = 17;
  private tribePinColorOrange = 'orange';
  private tribePinColorOrangeCount = 10;

  constructor(liveMapDTO: LiveMapDTO | ClientMapDTO) {
    this.currentMapProperties = this.getMapProperties()[liveMapDTO.map as MapKey] as MapProperty;
    if (undefined === this.currentMapProperties) {
      this.currentMapProperties = this.getMapProperties()['generic'] as MapProperty;
    }

    this.activeLayerId = this.currentMapProperties.layers?.[0]?.id ?? null;
    const activeLayer = this.currentMapProperties.layers?.find(l => l.id === this.activeLayerId);
    this.mapImage.src = activeLayer?.mapSrc ?? this.currentMapProperties.mapSrc;

    this.mapImage.onload = async () => {
      this.mapBounds = activeLayer?.bounds ?? this.currentMapProperties.bounds;
      console.log('imageOverlay.addTo in onload')
      this.updateMapBounds(this.mapBounds);
      this.mapInstance.setView([50, 50], 3);

      const obelisks = activeLayer?.obelisks ?? this.currentMapProperties.obelisks;
      if (obelisks) {
        this.createObelisks(obelisks);
      }
      this.updateMarkers(liveMapDTO.tribes, liveMapDTO.players ?? []);
      this.onReady?.(this.mapBounds);
    };
  }

  switchLayer(layerId: string) {
    if (!this.currentMapProperties.layers) return;
    const layer = this.currentMapProperties.layers.find((l) => l.id === layerId);
    if (!layer) return;

    this.activeLayerId = layerId;
    this.mapImage.src = layer.mapSrc;

    const bounds = layer.bounds ?? this.currentMapProperties.bounds;
    this.mapBounds = bounds;

    if (this.mapOverlay) {
      this.mapOverlay.setUrl(layer.mapSrc);
      this.mapOverlay.setBounds(bounds);
    }

    const obelisks = layer.obelisks ?? this.currentMapProperties.obelisks;
    if (obelisks) {
      this.createObelisks(obelisks);
    } else {
      for (const marker of this.obeliskMarkers) {
        this.mapInstance.removeLayer(marker);
      }
      this.obeliskMarkers = [];
    }

    this.mapInstance.fitBounds(this.mapBounds);
    this.updateMarkers(this.lastTribes, this.lastPlayers);
  }

  getMapProperties(): typeof mapProperties {
    return mapProperties;
  }

  updateMapBounds(bounds: L.LatLngBoundsExpression) {
    this.mapBounds = bounds;
    if (!this.mapOverlay) {
      console.log('updateMapBounds - imageOverlay.addTo')
      this.mapOverlay = L.imageOverlay(this.mapImage.src, bounds).addTo(this.mapInstance);
    } else {
      this.mapOverlay.setBounds(bounds);
    }

    // Fit map to new bounds
    this.mapInstance.fitBounds(this.mapBounds);

    // TODO: Refresh all marker positions
    this.repositionAllMarkers();
  }

  repositionAllMarkers() {
    const activeLayer = this.currentMapProperties.layers?.find(l => l.id === this.activeLayerId);
    const obelisks = activeLayer?.obelisks ?? this.currentMapProperties.obelisks ?? [];
    for (let i = 0; i < this.obeliskMarkers.length; i++) {
      const obelisk = obelisks[i];
      const marker = this.obeliskMarkers[i];
      if (!obelisk || !marker) continue;
      const projected = this.projectLogicalToLatLng(obelisk.x, obelisk.y, this.mapBounds);
      marker.setLatLng([projected.lat, projected.lng]);
    }

    for (const [id, marker] of this.tribeMarkers) {
      const pos = this.tribeLogicalPositions.get(id);
      if (!pos) continue;

      marker.setLatLng(
        this.projectLogicalToLatLng(pos.y, pos.x, this.mapBounds)
      );
    }

    for (const [id, marker] of this.playerMarkers) {
      const pos = this.playerLogicalPositions.get(id);
      if (!pos) continue;

      marker.setLatLng(
        this.projectLogicalToLatLng(pos.y, pos.x, this.mapBounds)
      );
    }
  }

  private projectLogicalToLatLng(
    logicalY: number,
    logicalX: number,
    bounds: L.LatLngBoundsExpression
  ): L.LatLng {
    const [[minLat, minLng], [maxLat, maxLng]] = bounds as [
      [number, number],
      [number, number]
    ];

    const activeLayer = this.currentMapProperties.layers?.find(l => l.id === this.activeLayerId);
    const offset = activeLayer?.coordOffset ?? this.currentMapProperties.coordOffset ?? { x: 0, y: 0 };
    const scale = activeLayer?.coordScale ?? this.currentMapProperties.coordScale ?? { x: 1, y: 1 };

    // Transform game coords into 0-100 image space
    const imageX = (logicalX - offset.x) / scale.x;
    const imageY = (logicalY - offset.y) / scale.y;

    const lat = minLat + (imageY / 100) * (maxLat - minLat);
    const lng = minLng + (imageX / 100) * (maxLng - minLng);

    return L.latLng(lat, lng);
  }

  updateMarkers(
    tribes: TribeDTO[] | undefined,
    players: (PlayerDTO | ClientPlayerDTO)[] | undefined,
  ) {
    if (tribes !== undefined) this.lastTribes = tribes;
    if (players !== undefined) this.lastPlayers = players;

    const activeLayer = this.currentMapProperties.layers?.find(l => l.id === this.activeLayerId);
    const filterFn = activeLayer?.filter;

    const filteredTribes = filterFn ? this.lastTribes.filter(filterFn) : this.lastTribes;
    const filteredPlayers = filterFn ? this.lastPlayers.filter(filterFn) : this.lastPlayers;

    if (filteredTribes != undefined) {
      this.updateMarkersGeneric<TribeDTO>(
        filteredTribes,
        (t) => t.tribeid.toString(),
        (t) => {
          const lastStructureUpdateTime = Math.trunc((Math.trunc(t.elapsedTime) - Math.trunc(t.lastInAllyRangeTime)) / 60 / 60 / 24); // convert seconds to days
          return this.createPopupContent([
            `Tribe: ${t.tribename}`,
            `Last update: ${lastStructureUpdateTime} days`,
            `cheat SetPlayerPos ${t.x_ue4} ${t.y_ue4} ${t.z_ue4}`,
          ]);
        },
        this.tribeMarkers,
        this.tribeLogicalPositions,
        'home',
        (t) => {
          const lastStructureUpdateTime = this.getLastStructureUpdateTimeInDays(t.elapsedTime, t.lastInAllyRangeTime);
          return this.getTribePinColor(lastStructureUpdateTime) as MarkerColor;
        }
      );
    }

    if (filteredPlayers != undefined) {
      this.updateMarkersGeneric<PlayerDTO | ClientPlayerDTO>(
        filteredPlayers,
        (p) => ('playerId' in p ? p.playerId : p.steamid),
        (p) =>
          this.createPopupContent([
            `Player: ${p.playername}`,
            `Tribe: ${p.tribename}`,
            `cheat SetPlayerPos ${p.x_ue4} ${p.y_ue4} ${p.z_ue4}`,
          ]),
        this.playerMarkers,
        this.playerLogicalPositions,
        'user',
        (p) => 'yellow'
      );
    }
  }

  private createPopupContent(lines: string[]): HTMLElement {
    const content = document.createElement('div');
    lines.forEach((line, index) => {
      if (index > 0) content.append(document.createElement('br'));
      content.append(document.createTextNode(line));
    });
    return content;
  }

  private updateMarkersGeneric<T extends PositionDTO>(
    data: T[],
    // eslint-disable-next-line no-unused-vars
    getId: (_item: T) => string,
    // eslint-disable-next-line no-unused-vars
    getPopupContent: (_item: T) => HTMLElement,
    markerMap: Map<string, L.Marker>,
    logicalMap: Map<string, { x: number; y: number }>,
    icontype: MarkerIcon,
    markerColor: (_item: T) => MarkerColor
  ) {
    const updatedIds = new Set<string>();
    console.log(data);
    console.log(icontype);
    for (const item of data) {
      const id = getId(item);
      updatedIds.add(id);

      // ✅ SOURCE OF TRUTH
      logicalMap.set(id, {
        x: item.x_pos,
        y: item.y_pos,
      });

      const projected = this.projectLogicalToLatLng(
        item.y_pos,
        item.x_pos,
        this.mapBounds
      );

      const marker = markerMap.get(id);

      if (marker) {
        // Move existing marker
        marker.setLatLng(projected);
      } else {
        // Create new marker
        // TODO: create all marker with projectLogicalToLatLng()
        const newMarker = this.createMarker(projected.lat, projected.lng, icontype, markerColor(item)).bindPopup(getPopupContent(item)).addTo(this.mapInstance);

        markerMap.set(id, newMarker);
      }
    }

    // Remove old markers
    for (const [id, marker] of markerMap) {
      if (!updatedIds.has(id)) {
        this.mapInstance.removeLayer(marker);
        markerMap.delete(id);
        logicalMap.delete(id);
      }
    }
  }

  private createMarker(x: number, y: number, icontype: MarkerIcon, markerColor: MarkerColor): Marker {
    const icon = this.createDivIcon(icontype, markerColor, this.ICONSIZE);
    const marker = new Marker([x, y], {
      icon: icon,
    });
    return marker;
  }

  private convertColorToSCSSVariable(color: MarkerColor): string {
    const colorMap: Record<MarkerColor, string> = {
      orange: '--p-orange-400',
      red: '--p-rose-600',
      green: '--p-primary-color',
      yellow: '--p-yellow-300',
    };
    return colorMap[color] ?? '--p-text-primary-color';
  }

  private createDivIcon(icon: MarkerIcon, color: MarkerColor, size: number): L.DivIcon {
    return L.divIcon({
      html: `
        <svg xmlns="http://www.w3.org/2000/svg"
            width="${size}" height="${size * 1.6}"
            viewBox="0 0 16 26"
            style="display:block;overflow:visible;">
          <!-- Marker pin shape -->
          <path d="M8 25s8-8.5 8-15A8 8 0 0 0 0 10c0 6.5 8 15 8 15z"
                fill="var(${this.convertColorToSCSSVariable(color)})" />

          <!-- Centered PrimeIcons icon -->
          <foreignObject x="0" y="3" width="16" height="12">
            <div xmlns="http://www.w3.org/1999/xhtml"
                style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;">
              <i class="pi pi-${icon}"
                style="color:var(--p-primary-contrast-color);font-size:${size * 0.49}px;line-height:1;"></i>
            </div>
          </foreignObject>
        </svg>
      `,
      className: '',
      iconSize: [size, size * 1.5],
      iconAnchor: [size / 2, size * 1.5],
    });
  }

  createObelisks(obelisks: Obelisk[]) {
    // Clear existing obelisk markers first
    for (const marker of this.obeliskMarkers) {
      this.mapInstance.removeLayer(marker);
    }
    this.obeliskMarkers = [];

    for (const obelisk of obelisks) {
      const icon = L.icon({
        iconUrl: obelisk.src,
        iconSize: [30, 128],
        iconAnchor: [10, 90],
        popupAnchor: [0, -88],
      });
      const projected = this.projectLogicalToLatLng(obelisk.x, obelisk.y, this.mapBounds);
      const marker = new Marker([projected.lat, projected.lng], {
        icon: icon,
      }).addTo(this.mapInstance);
      this.obeliskMarkers.push(marker);
    }
  }

  private getLastStructureUpdateTimeInDays(elapsedTime: number, lastInAllyRangeTime: number): number {
    return Math.trunc((Math.trunc(elapsedTime) - Math.trunc(lastInAllyRangeTime)) / 60 / 60 / 24); // convert seconds to days
  }

  private getTribePinColor(lastStructureUpdateTime: number) {
    if (lastStructureUpdateTime < this.tribePinColorOrangeCount) {
      // green
      return this.tribePinColor;
    } else if (lastStructureUpdateTime < this.tribePinColorExpiredCount) {
      // orange
      return this.tribePinColorOrange;
    } else {
      return this.tribePinColorExpired;
    }
  }
}
