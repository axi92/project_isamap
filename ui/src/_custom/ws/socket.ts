import { reactive } from 'vue';
import { io } from 'socket.io-client';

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

export default socket;
