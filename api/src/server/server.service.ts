import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { LowdbService } from '@/lowdb/lowdb.service';
import { ServerEntry, ServerInfo, AdminServerInfo } from './server.interface';
import { COLLECTION } from '@/lowdb/lowdb.constants';
import { v4 as uuidv4 } from 'uuid';
import { createHmac } from 'node:crypto';
import { ServerCreateDto } from './dto/serverCreate.dto';
import { UserService } from '@/user/user.service';
import {
  ERROR_INVALID_OWNER,
  ERROR_SERVER_LIMIT_REACHED,
  MAX_SERVERS_PER_USER,
} from './server.constants';
// Import types from local DTO file (not shared, to use class-transformer)
import type {
  LiveMapDTO,
  ServerData,
  ClientMapDTO,
  ClientPlayerDTO,
} from './dto/server.dto';
import { calibrationServerData } from './server.test.data';
import { UserCreatDto } from '@/user/dto/userCreate.dto';
import { EventGateway } from '@/event/event.gateway';

@Injectable()
export class ServerService {
  private readonly logger = new Logger('ServerService');
  private serverData = new Map<string, ServerData>();
  private readonly updateWindows = new Map<
    string,
    { windowStartedAt: number; count: number }
  >();

  constructor(
    private readonly dbService: LowdbService,
    private readonly userService: UserService,
    @Inject(forwardRef(() => EventGateway))
    private readonly eventGateway: EventGateway,
  ) {}

  async getAll() {
    return this.dbService.getAllEntries('servers');
  }

  async create(
    serverCreateDto: ServerCreateDto,
  ): Promise<ServerEntry | BadRequestException> {
    return new Promise(async (resolve, reject) => {
      // check if owner exists
      if (!(await this.userService.doesUserExist(serverCreateDto.owner))) {
        return reject(new BadRequestException(ERROR_INVALID_OWNER));
      }
      // Check server limit
      const serverCount = (await this.getByOwner(serverCreateDto.owner)).length;
      if (serverCount >= MAX_SERVERS_PER_USER) {
        return reject(new ForbiddenException(ERROR_SERVER_LIMIT_REACHED));
      }
      const chain = this.dbService.getDBChain();
      const dbData = chain.get(COLLECTION.SERVERS).value() as ServerEntry[];
      const newEntry = {
        owner: serverCreateDto.owner,
        privateId: uuidv4(),
        publicId: uuidv4(),
        description: serverCreateDto.description,
      } as ServerEntry;
      dbData.push(newEntry);
      chain.set(COLLECTION.SERVERS, dbData);
      this.dbService.flushDataToDisk = true;
      return resolve(newEntry);
    });
  }

  async delete(publicId: string): Promise<boolean> {
    return new Promise(async (resolve) => {
      const result = await this.findServerByPublicId(publicId);
      if (result === null) {
        return resolve(false);
      } else {
        this.dbService.getDb().data.servers = this.dbService
          .getDb()
          .data.servers.filter((item) => item.publicId !== publicId);
        this.dbService.flushDataToDisk = true;
        this.serverData.delete(publicId);
        this.updateWindows.delete(publicId);
        return resolve(true);
      }
    });
  }

  async findServerByPrivateId(privateId: string): Promise<ServerEntry | null> {
    return new Promise(async (resolve) => {
      const result = this.dbService
        .getDBChain()
        .get('servers')
        .find({ privateId: privateId })
        .value();
      if (!result) {
        return resolve(null);
      } else {
        return resolve(result);
      }
    });
  }

  async findServerByPublicId(publicId: string): Promise<ServerEntry | null> {
    return new Promise(async (resolve) => {
      const result = this.dbService
        .getDBChain()
        .get('servers')
        .find({ publicId: publicId })
        .value();
      if (!result) {
        return resolve(null);
      } else {
        return resolve(result);
      }
    });
  }

  async getAllForAdmin(): Promise<AdminServerInfo[]> {
    return new Promise(async (resolve) => {
      const allServers = this.dbService
        .getDBChain()
        .get('servers')
        .value() as ServerEntry[];

      const allUsers = (await this.userService.getAll()) as UserCreatDto[];
      const userMap = new Map(allUsers.map((u) => [u.userId, u.username]));

      const merged = allServers.map(({ publicId, description, owner }) => {
        const data = this.serverData.get(publicId);
        return {
          publicId,
          description,
          ownerUserId: owner,
          ownerUsername: userMap.get(owner) ?? owner,
          ...(data
            ? {
                lastUpdate: data.lastUpdate,
                playerCount: data.players ? data.players.length : 0,
                serverName: data.servername,
                map: data.map,
              }
            : {}),
        } as AdminServerInfo;
      });

      resolve(merged);
    });
  }

  async getByOwner(owner: string): Promise<ServerInfo[]> {
    return new Promise(async (resolve) => {
      const result = this.dbService
        .getDBChain()
        .get('servers')
        .filter({ owner: owner })
        .value() as ServerEntry[];

      const merged = result.map(
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        ({ privateId, publicId, owner, description }) => {
          //privateId and owner is seperated from the rest and not added later in the return so the data is stripped
          const data = this.serverData.get(publicId);
          return {
            publicId,
            description,
            ...(data
              ? {
                  lastUpdate: data.lastUpdate,
                  playerCount: data.players ? data.players.length : 0,
                  serverName: data.servername,
                  map: data.map,
                }
              : {}),
          };
        },
      );
      resolve(merged);
    });
  }

  private toClientMapDTO(
    publicId: string,
    data: LiveMapDTO,
    identityKey: string,
  ): ClientMapDTO {
    const players: ClientPlayerDTO[] | undefined = data.players?.map(
      ({ steamid, ...player }) => ({
        ...player,
        playerId: createHmac('sha256', identityKey)
          .update(steamid)
          .digest('hex'),
      }),
    );

    return {
      publicId,
      map: data.map,
      servername: data.servername,
      serverclock: data.serverclock,
      tribes: data.tribes,
      dinos: data.dinos,
      players,
    };
  }

  private isUpdateRateLimited(publicId: string): boolean {
    const now = Date.now();
    const window = this.updateWindows.get(publicId);
    if (!window || now - window.windowStartedAt >= 1000) {
      this.updateWindows.set(publicId, { windowStartedAt: now, count: 1 });
      return false;
    }

    if (window.count >= 5) return true;
    window.count += 1;
    return false;
  }

  async processData(
    liveMapDto: LiveMapDTO,
  ): Promise<{ success: boolean; publicId?: string; rateLimited?: boolean }> {
    this.logger.debug(`Processing data for server: ${liveMapDto.servername}`);
    const result = await this.findServerByPrivateId(liveMapDto.privateid);
    if (result === null) return { success: false };
    if (this.isUpdateRateLimited(result.publicId)) {
      return { success: false, rateLimited: true };
    }

    const serverData = liveMapDto as ServerData;
    serverData.lastUpdate = new Date().toISOString();
    this.serverData.set(result.publicId, serverData);

    // Publish an explicit browser-safe projection; raw credential and Steam IDs stay server-side.
    const clientData = this.toClientMapDTO(
      result.publicId,
      serverData,
      result.privateId,
    );
    this.eventGateway.broadcastMapData(result.publicId, clientData);

    return { success: true, publicId: result.publicId };
  }

  getServerDataByPublicId(publicId: string): ClientMapDTO | null {
    if (publicId.startsWith('fixtures_')) {
      const serverData = structuredClone(calibrationServerData);
      const fixtureName = publicId.slice('fixtures_'.length);
      serverData.map = fixtureName;
      return this.toClientMapDTO(publicId, serverData, serverData.privateid);
    }

    const data = this.serverData.get(publicId);
    if (!data) return null;
    const serverEntry = this.dbService
      .getDBChain()
      .get('servers')
      .find({ publicId })
      .value() as ServerEntry | undefined;
    if (!serverEntry) return null;
    return this.toClientMapDTO(publicId, data, serverEntry.privateId);
  }
}
