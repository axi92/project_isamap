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
import type { MapDataBroadcastDTO, ClientMapDTO } from '@/server/dto/server.dto';

@Injectable()
@WebSocketGateway({
  cors: true,
})
export class EventGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(EventGateway.name);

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
    @MessageBody() publicId: string,
    @ConnectedSocket() client: Socket,
  ) {
    this.logger.verbose('mapdata request for publicId:', publicId);

    // Join the room for this server
    client.join(`server:${publicId}`);

    // Get current data and emit to this client
    const data = this.serverService.getServerDataByPublicId(publicId);
    if (data) {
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
      client.emit('mapdata', broadcast);
    }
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
