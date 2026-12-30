import { reactive } from 'vue';
import { io } from 'socket.io-client';
import type { MapDataBroadcastDTO } from '@/_custom/service/map/dto/map.dto';

const URL = __API_ORIGIN__;

const socket = io(URL);

export const state = reactive({
  connected: false,
  socket: socket,
});

socket.on('connect', () => {
  state.connected = true;
  console.log('Socket connected');
});

socket.on('disconnect', () => {
  state.connected = false;
  console.log('Socket disconnected');
});

// Handle broadcast mapdata updates from server
socket.on('mapdata', (data: MapDataBroadcastDTO) => {
  console.log('socket.ts => Received mapdata broadcast:', data);
  // The EventService will handle emitting to mitt
});

export default socket;
