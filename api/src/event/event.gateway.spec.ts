import { EventGateway } from './event.gateway';
import { ServerService } from '@/server/server.service';
import type { Socket } from 'socket.io';

describe('EventGateway map subscriptions', () => {
  const publicId = '123e4567-e89b-12d3-a456-426614174000';
  let gateway: EventGateway;
  let getServerDataByPublicId: ReturnType<typeof vi.fn>;

  function createClient(initialRooms: string[] = ['socket-id']) {
    const rooms = new Set(initialRooms);
    const client = {
      rooms,
      data: {},
      emit: vi.fn(),
      join: vi.fn(async (room: string) => {
        rooms.add(room);
      }),
      leave: vi.fn(async (room: string) => {
        rooms.delete(room);
      }),
    } as unknown as Socket;
    return client;
  }

  beforeEach(() => {
    getServerDataByPublicId = vi.fn().mockReturnValue({
      map: 'TheIsland_WP',
      servername: 'Test server',
      serverclock: '00:00',
      players: [],
      privateid: 'must-not-be-broadcast',
    });
    gateway = new EventGateway({
      getServerDataByPublicId,
    } as unknown as ServerService);
  });

  it('does not join a room for invalid or unknown IDs', async () => {
    const client = createClient();
    await gateway.onMapDataRequest({ publicId }, client);
    expect(getServerDataByPublicId).not.toHaveBeenCalled();
    expect(client.join).not.toHaveBeenCalled();

    getServerDataByPublicId.mockReturnValueOnce(null);
    await gateway.onMapDataRequest(publicId, client);
    expect(client.join).not.toHaveBeenCalled();
  });

  it('replaces previous map rooms and broadcasts only the safe projection', async () => {
    const client = createClient(['socket-id', 'server:old-map']);
    await gateway.onMapDataRequest(publicId, client);

    expect(client.leave).toHaveBeenCalledWith('server:old-map');
    expect(client.join).toHaveBeenCalledWith(`server:${publicId}`);
    expect(client.emit).toHaveBeenCalledWith('mapdata', {
      publicId,
      data: {
        publicId,
        map: 'TheIsland_WP',
        servername: 'Test server',
        serverclock: '00:00',
        players: [],
        tribes: undefined,
        dinos: undefined,
      },
    });
    const sentPayload = client.emit.mock.calls[0]?.[1];
    expect(JSON.stringify(sentPayload)).not.toContain('privateid');
  });

  it('limits mapdata requests per socket', async () => {
    const client = createClient();
    for (let i = 0; i < 6; i += 1) {
      await gateway.onMapDataRequest(publicId, client);
    }

    expect(getServerDataByPublicId).toHaveBeenCalledTimes(5);
  });

  it('only leaves a room for a valid ID', async () => {
    const client = createClient();
    await gateway.onMapDataUnsubscribe('../other-room', client);
    expect(client.leave).not.toHaveBeenCalled();

    await gateway.onMapDataUnsubscribe(publicId, client);
    expect(client.leave).toHaveBeenCalledWith(`server:${publicId}`);
  });
});
