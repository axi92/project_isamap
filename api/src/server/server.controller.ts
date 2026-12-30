import {
  Body,
  Controller,
  Post,
  Get,
  ValidationPipe,
  NotFoundException,
  Delete,
  Logger,
  Param,
  Req,
  ForbiddenException,
  UnauthorizedException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ServerService } from './server.service';
import { LiveMapDTO, publicIdDTO } from './dto/server.dto';
import { ServerCreateDto } from './dto/serverCreate.dto';
import type { Request } from 'express';
import { UserCreatDto } from '@/user/dto/userCreate.dto';
import { ConfigurationService } from '@/configuration/configuration.service';

@Controller('servers')
export class ServerController {
  private readonly logger = new Logger('ServerController');
  constructor(
    private readonly servers: ServerService,
    private readonly configurationService: ConfigurationService,
  ) {}
  /*
  - Get server list for session owner
    GET /servers/list
  - Get server data for publicId:
    GET /servers/:id
  - Create server:
    POST /servers/create
  - Change server description
    PATCH /servers/:id
  - Delete Server
    DELETE /servers/:id
  */

  @Get('list') // GET /servers/list
  async myServers(@Req() req: Request) {
    const userSession: UserCreatDto = req.user as UserCreatDto;
    if (req.isAuthenticated()) {
      return await this.servers.getByOwner(userSession.userId);
    } else {
      throw new UnauthorizedException();
    }
  }

  @Get('admin/list') // GET /servers/admin/list - admin only
  async adminAllServers(@Req() req: Request) {
    if (!req.isAuthenticated()) throw new UnauthorizedException();
    const userSession: UserCreatDto = req.user as UserCreatDto;
    if (!this.configurationService.isAdmin(userSession.userId)) {
      throw new ForbiddenException();
    }
    return await this.servers.getAllForAdmin();
  }

  @Post('data') // Gameserver sending data to webserver
  async processData(@Body(ValidationPipe) liveMapDto: LiveMapDTO) {
    const response = await this.servers.processData(liveMapDto);
    if (response.rateLimited) {
      throw new HttpException(
        'Too many map updates',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!response.success) {
      throw new UnauthorizedException();
    }
    return; // http 201
  }

  @Get('data/:publicId') // Getting map data for livemap view
  getData(
    @Param(new ValidationPipe({ transform: true }))
    { publicId }: publicIdDTO,
  ) {
    this.logger.log(`get data for ${publicId}`);
    const response = this.servers.getServerDataByPublicId(publicId);
    if (response === null) {
      throw new NotFoundException();
    } else {
      return response;
    }
  }

  @Post('create') // Create a new server
  async createServer(
    @Body(ValidationPipe) serverCreateDto: ServerCreateDto,
    @Req() req: Request,
  ) {
    if (req.isAuthenticated()) {
      const userSession: UserCreatDto = req.user as UserCreatDto;
      if (userSession.userId == serverCreateDto.owner) {
        // create server
        // return publicID, privateID, description
        this.logger.log(
          `create for user: ${userSession.username} id: ${userSession.userId}`,
        );
        return await this.servers.create(serverCreateDto);
      } else {
        throw new ForbiddenException();
      }
    } else {
      throw new UnauthorizedException();
    }
  }

  @Delete('delete') // Delete a server
  async deleteServer(
    @Body(ValidationPipe) payload: publicIdDTO,
    @Req() req: Request,
  ) {
    const userSession: UserCreatDto = req.user as UserCreatDto;
    this.logger.log(`delete: ${userSession.userId}, ${payload.publicId}`);
    if (req.isAuthenticated()) {
      const server = await this.servers.findServerByPublicId(payload.publicId);
      if (null === server) throw new ForbiddenException();
      if (userSession.userId == server.owner) {
        // delete server
        // return publicID, privateID, description
        this.logger.warn(
          `delete for user: ${userSession.username} id: ${userSession.userId}, publicId: ${payload.publicId}`,
        );
        await this.servers.delete(payload.publicId);
        return;
      } else {
        throw new ForbiddenException();
      }
    } else {
      throw new UnauthorizedException();
    }
  }
}
