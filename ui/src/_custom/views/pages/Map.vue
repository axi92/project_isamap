<script setup lang="ts">
defineOptions({ inheritAttrs: false });
import type { Map } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { inject, nextTick, onMounted, ref, reactive, watch, onUnmounted } from 'vue';
import type { EventService } from '@/_custom/event/event.service';
import { EventType } from '@/_custom/event/event.interface';
import { MapService } from '@/_custom/service/map/mapService'; // Maybe implement later when code works and we can refactor
import { useRoute } from 'vue-router';
import type { ClientMapDTO } from '@/_custom/service/map/dto/map.dto';
import type { MapLayer } from '@/_custom/service/map/map.interface';

//TODO: tweak coord system:
// Some sources:
// https://ark.wiki.gg/mw-1.43/extensions/DataMaps/modules/core/CoordinateSystem.js
// https://ark.wiki.gg/mw-1.43/extensions/DataMaps/modules/core/enums.js

const API_BASE_URL = __API_BASE_URL__;
const route = useRoute();
const mapId = route.params.id as string;
const es = inject<EventService>('es')!;
const leafletMap = ref<Map>();
let mapService: MapService;
const errorMessage = ref<Boolean>(false);
let mapPageActive = false;

const handleMapData = (data: ClientMapDTO) => {
  if (!mapPageActive || !mapService || data.publicId !== mapId) return;
  mapService.updateMarkers(data.tribes, data.players);
};

const layers = ref<MapLayer[]>([]);
const activeLayerId = ref<string | null>(null);

const showDebugDialog = ref(false);

const debugBounds = reactive({
  minLat: 0,
  minLng: 0,
  maxLat: 100,
  maxLng: 100,
});

const debugTransform = reactive({
  offsetX: 0,
  offsetY: 0,
  scaleX: 1,
  scaleY: 1,
});

watch(
  () => ({ ...debugTransform }),
  (t) => {
    if (!mapService) return;
    const activeLayer = mapService.currentMapProperties.layers?.find(
      (l) => l.id === mapService.activeLayerId
    );
    if (activeLayer) {
      activeLayer.coordOffset = { x: t.offsetX, y: t.offsetY };
      activeLayer.coordScale = { x: t.scaleX, y: t.scaleY };
    } else {
      mapService.currentMapProperties.coordOffset = { x: t.offsetX, y: t.offsetY };
      mapService.currentMapProperties.coordScale = { x: t.scaleX, y: t.scaleY };
    }
    mapService.repositionAllMarkers();
  },
  { deep: true }
);

watch(activeLayerId, (newLayerId) => {
  if (mapService && newLayerId) {
    mapService.switchLayer(newLayerId);

    // Sync debug bounds and transform values for active layer
    const activeLayer = mapService.currentMapProperties.layers?.find(
      (l) => l.id === newLayerId
    );
    const bounds = activeLayer?.bounds ?? mapService.currentMapProperties.bounds;
    const [[minLat, minLng], [maxLat, maxLng]] = bounds as [[number, number], [number, number]];
    debugBounds.minLat = minLat;
    debugBounds.minLng = minLng;
    debugBounds.maxLat = maxLat;
    debugBounds.maxLng = maxLng;

    const offset = activeLayer?.coordOffset ?? mapService.currentMapProperties.coordOffset ?? { x: 0, y: 0 };
    const scale = activeLayer?.coordScale ?? mapService.currentMapProperties.coordScale ?? { x: 1, y: 1 };
    debugTransform.offsetX = offset.x;
    debugTransform.offsetY = offset.y;
    debugTransform.scaleX = scale.x;
    debugTransform.scaleY = scale.y;
  }
});

onMounted(() => {
  mapPageActive = true;
  es.em().on(EventType.MAPDATA, handleMapData);
  nextTick(async () => {
    const mapData = await fetchMapData(mapId);
    if (!mapPageActive) return;
    if (mapData.map) {
      mapService = new MapService(mapData);
      leafletMap.value = mapService.mapInstance;
      es.requestMapData(mapId);

      layers.value = mapService.currentMapProperties.layers ?? [];
      activeLayerId.value = mapService.activeLayerId;

      mapService.onReady = (bounds) => {
        const [[minLat, minLng], [maxLat, maxLng]] = bounds as [[number, number], [number, number]];
        debugBounds.minLat = minLat;
        debugBounds.minLng = minLng;
        debugBounds.maxLat = maxLat;
        debugBounds.maxLng = maxLng;

        const activeLayer = mapService.currentMapProperties.layers?.find(
          (l) => l.id === mapService.activeLayerId
        );
        const offset = activeLayer?.coordOffset ?? mapService.currentMapProperties.coordOffset ?? { x: 0, y: 0 };
        const scale = activeLayer?.coordScale ?? mapService.currentMapProperties.coordScale ?? { x: 1, y: 1 };
        debugTransform.offsetX = offset.x;
        debugTransform.offsetY = offset.y;
        debugTransform.scaleX = scale.x;
        debugTransform.scaleY = scale.y;
      };
    } else {
      errorMessage.value = true;
    }
  });
  window.addEventListener('keydown', onKeydown);
});

onUnmounted(() => {
  mapPageActive = false;
  es.em().off(EventType.MAPDATA, handleMapData);
  es.releaseMapData(mapId);
  window.removeEventListener('keydown', onKeydown);
});

async function fetchMapData(publicID: string): Promise<ClientMapDTO> {
  const res = await fetch(`${API_BASE_URL}/servers/data/${publicID}`);
  const data = await res.json();
  return data as ClientMapDTO;
}

function copyBounds() {
  const { minLat, minLng, maxLat, maxLng } = debugBounds;
  const { offsetX, offsetY, scaleX, scaleY } = debugTransform;
  const text =
`bounds: [
  [${minLat}, ${minLng}],
  [${maxLat}, ${maxLng}],
],
coordOffset: { x: ${offsetX}, y: ${offsetY} },
coordScale: { x: ${scaleX}, y: ${scaleY} },`;
  navigator.clipboard.writeText(text);
}

function onKeydown(e: KeyboardEvent) {
  // ignore typing in inputs / dialogs
  const target = e.target as HTMLElement;
  if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;

  if (e.key.toLowerCase() === 'd') {
    showDebugDialog.value = !showDebugDialog.value;
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <Message v-if="errorMessage" severity="error" icon="pi pi-times-circle" class="mb-2">Server not found, or not
      sending data!</Message>
  </div>
  <div v-if="!errorMessage" class="map-wrapper w-full relative">
    <div id="map" class="w-full h-full z-0"></div>

    <!-- Floating Layer Switcher Overlay -->
    <div
      v-if="layers && layers.length > 0"
      class="absolute top-4 right-4 z-[1000] bg-surface-0 dark:bg-surface-900 border border-surface p-2 rounded-border shadow-md flex flex-col gap-2 min-w-32"
    >
      <span class="text-xs font-semibold text-muted-color px-1">Map Layer</span>
      <SelectButton
        v-model="activeLayerId"
        :options="layers"
        optionLabel="displayName"
        optionValue="id"
        :allowEmpty="false"
      />
    </div>
  </div>

<Dialog
  v-model:visible="showDebugDialog"
  modal
  header="Debug Map Bounds"
  :style="{ width: '28rem' }"
>
  <div class="grid grid-cols-2 gap-3">
    <div>
      <label class="text-sm">Min Lat</label>
      <InputNumber v-model="debugBounds.minLat" inputClass="w-full" />
    </div>
    <div>
      <label class="text-sm">Min Lng</label>
      <InputNumber v-model="debugBounds.minLng" inputClass="w-full" />
    </div>
    <div>
      <label class="text-sm">Max Lat</label>
      <InputNumber v-model="debugBounds.maxLat" inputClass="w-full" />
    </div>
    <div>
      <label class="text-sm">Max Lng</label>
      <InputNumber v-model="debugBounds.maxLng" inputClass="w-full" />
    </div>
  </div>

  <Divider />

  <div class="grid grid-cols-2 gap-3">
    <div>
      <label class="text-sm">Offset X</label>
      <InputNumber v-model="debugTransform.offsetX" inputClass="w-full" :minFractionDigits="1" :maxFractionDigits="4" />
    </div>
    <div>
      <label class="text-sm">Offset Y</label>
      <InputNumber v-model="debugTransform.offsetY" inputClass="w-full" :minFractionDigits="1" :maxFractionDigits="4" />
    </div>
    <div>
      <label class="text-sm">Scale X</label>
      <InputNumber v-model="debugTransform.scaleX" inputClass="w-full" :minFractionDigits="2" :maxFractionDigits="4" />
    </div>
    <div>
      <label class="text-sm">Scale Y</label>
      <InputNumber v-model="debugTransform.scaleY" inputClass="w-full" :minFractionDigits="2" :maxFractionDigits="4" />
    </div>
  </div>

  <template #footer>
    <div class="flex justify-between w-full">
      <Button
        label="Copy bounds"
        icon="pi pi-copy"
        severity="secondary"
        variant="outlined"
        @click="copyBounds"
      />
      <Button
        label="Close"
        severity="secondary"
        @click="showDebugDialog = false"
      />
    </div>
  </template>
</Dialog>
</template>

<style>
.map-wrapper {
  height: calc(100vh);
}

#map {
  background-color: transparent;
}
</style>
