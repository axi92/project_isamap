import { forwardRef, Inject, Injectable, Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ServerService } from '@/server/server.service';
import type {
  MapDataBroadcastDTO,
  ClientMapDTO,
} from '@/server/dto/server.dto';

@Injectable()
@WebSocketGateway({
  cors: true,
})
export class EventGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(EventGateway.name);
  private readonly mapDataRequests = new WeakMap<
    Socket,
    { windowStartedAt: number; count: number }
  >();

  constructor(
    @Inject(forwardRef(() => ServerService))
    private serverService: ServerService,
  ) {}

  @WebSocketServer()
  io: Server;

  afterInit() {
    this.logger.log('Websocket initialized');
  }

  handleConnection(client: Socket) {
    this.logger.verbose(`client connected ${client.id}`);
    client.emit('data', 'connected to server');
  }

  handleDisconnect(client: Socket) {
    this.logger.verbose(`Websocket client ${client.id} disconnected`);
  }

  @SubscribeMessage('mapdata')
  async onMapDataRequest(
    @MessageBody() publicId: unknown,
    @ConnectedSocket() client: Socket,
  ) {
    if (!this.isValidPublicId(publicId) || this.isMapDataRateLimited(client)) {
      return;
    }

    // Only subscribe to known maps; invalid IDs must not create arbitrary rooms.
    const data = this.serverService.getServerDataByPublicId(publicId);
    if (!data) return;

    const room = `server:${publicId}`;
    for (const joinedRoom of client.rooms) {
      if (joinedRoom.startsWith('server:') && joinedRoom !== room) {
        await client.leave(joinedRoom);
      }
    }
    await client.join(room);

    // Create a browser-safe payload by explicitly projecting fields.
    const broadcast: MapDataBroadcastDTO = {
      publicId,
      data: {
        publicId,
        map: data.map,
        servername: data.servername,
        serverclock: data.serverclock,
        tribes: data.tribes,
        dinos: data.dinos,
        players: data.players,
      } as ClientMapDTO,
    };
    client.emit('mapdata', broadcast);
  }

  @SubscribeMessage('unmapdata')
  async onMapDataUnsubscribe(
    @MessageBody() publicId: unknown,
    @ConnectedSocket() client: Socket,
  ) {
    if (!this.isValidPublicId(publicId)) return;
    await client.leave(`server:${publicId}`);
  }

  private isValidPublicId(publicId: unknown): publicId is string {
    return (
      typeof publicId === 'string' &&
      /^(fixtures_[A-Za-z0-9_-]{1,64}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/.test(
        publicId,
      )
    );
  }

  private isMapDataRateLimited(client: Socket): boolean {
    const now = Date.now();
    const requestState = this.mapDataRequests.get(client);
    if (!requestState || now - requestState.windowStartedAt >= 1000) {
      this.mapDataRequests.set(client, { windowStartedAt: now, count: 1 });
      return false;
    }

    if (requestState.count >= 5) return true;
    requestState.count += 1;
    return false;
  }

  /**
   * Broadcast map data update to all clients subscribed to a specific server
   * NOTE: privateid is NEVER sent to clients - it's only used for authentication
   */
  broadcastMapData(publicId: string, data: ClientMapDTO): void {
    this.logger.verbose(`Broadcasting mapdata for server: ${publicId}`);

    // Create broadcast payload - NO privateid for security!
    const broadcast: MapDataBroadcastDTO = {
      publicId,
      data: {
        publicId,
        map: data.map,
        servername: data.servername,
        serverclock: data.serverclock,
        tribes: data.tribes,
        dinos: data.dinos,
        players: data.players,
      } as ClientMapDTO,
    };

    // Emit to all clients in the server room
    this.io.to(`server:${publicId}`).emit('mapdata', broadcast);
  }
}
