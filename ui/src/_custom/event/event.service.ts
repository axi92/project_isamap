import socket from '@/_custom/ws/socket';
import { EventType } from './event.interface';
import type { Events } from './event.interface';
import type { Emitter } from 'mitt';
import type { MapDataBroadcastDTO } from '@/_custom/service/map/dto/map.dto';

export class EventService {
  private readonly em2: Emitter<Events>;

  constructor(em2: Emitter<Events>) {
    this.em2 = em2;
    this.registerEvents();
  }

  public em(): Emitter<Events> {
    return this.em2;
  }

  public requestMapData(publicId: string) {
    socket.emit(EventType.MAPDATA, publicId);
  }

  public releaseMapData(publicId: string) {
    socket.emit('unmapdata', publicId);
  }

  private registerEvents() {
    socket.on(EventType.CONNECT, () => {
      this.em2.emit(EventType.CONNECT, true);
    });

    socket.on(EventType.DISCONNECT, () => {
      this.em2.emit(EventType.DISCONNECT, false);
    });

    socket.on(EventType.DATA, (data) => {
      this.em2.emit(EventType.DATA, data);
    });

    // Handle both request-response and broadcast mapdata
    socket.on(EventType.MAPDATA, (data: MapDataBroadcastDTO | string) => {
      // If data is a string (old format), convert to object
      if (typeof data === 'string') {
        try {
          const { map, servername, serverclock, tribes, dinos, players } = JSON.parse(data);
          this.em2.emit(EventType.MAPDATA, {
            publicId: '', // Unknown in this case
            map,
            servername,
            serverclock,
            tribes,
            dinos,
            players,
          });
        } catch (e) {
          console.error('Failed to parse MAPDATA string:', data, e);
        }
      } else {
        // New format: broadcast with publicId and ClientMapDTO data
        this.em2.emit(EventType.MAPDATA, data.data);
      }
    });
  }
}
