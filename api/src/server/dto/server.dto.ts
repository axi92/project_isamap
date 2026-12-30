import { Transform, Type } from 'class-transformer';
import {
  IsString,
  IsNumber,
  ValidateNested,
  IsNotEmpty,
  IsArray,
  IsOptional,
  Matches,
  MaxLength,
  ArrayMaxSize,
} from 'class-validator';

// Backend DTOs with class-validator decorators
// These match the shared interfaces in shared/map.dto.ts
// When modifying these, ensure the shared interfaces are updated too

class TribeDTO {
  @Transform(({ value }) => parseFloat(value))
  @IsNotEmpty()
  @IsNumber()
  tribeid: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNotEmpty()
  @IsNumber()
  x_pos: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNotEmpty()
  @IsNumber()
  y_pos: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNotEmpty()
  @IsNumber()
  x_ue4: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNotEmpty()
  @IsNumber()
  y_ue4: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNotEmpty()
  @IsNumber()
  z_ue4: number;

  @IsString()
  @MaxLength(128)
  tribename: string;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  decayDestructionTime: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  lastInAllyRangeTime: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNotEmpty()
  @IsNumber()
  elapsedTime: number;
}

class DinoDTO {
  @IsString()
  @MaxLength(256)
  class: string;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  x_pos: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  y_pos: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  x_ue4: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  y_ue4: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  z_ue4: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  id: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  level: number;
}

class PlayerDTO {
  @IsString()
  @MaxLength(64)
  steamid: string;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  x_pos: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  y_pos: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  x_ue4: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  y_ue4: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  z_ue4: number;

  @IsString()
  @MaxLength(128)
  playername: string;

  @IsString()
  @MaxLength(128)
  tribename: string;
}

export class ClientPlayerDTO {
  @IsString()
  @MaxLength(64)
  playerId: string;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  x_pos: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  y_pos: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  x_ue4: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  y_ue4: number;

  @Transform(({ value }) => parseFloat(value))
  @IsNumber()
  z_ue4: number;

  @IsString()
  @MaxLength(128)
  playername: string;

  @IsString()
  @MaxLength(128)
  tribename: string;
}

export class publicIdDTO {
  @IsNotEmpty()
  @IsString()
  @Matches(
    /^(fixtures_[A-Za-z0-9_-]{1,64}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/,
    {
      message: 'id must be a fixture identifier or a UUID',
    },
  )
  publicId: string;
}

export class LiveMapDTO {
  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  privateid: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  map: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(128)
  servername: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  serverclock: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => TribeDTO)
  tribes?: TribeDTO[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => DinoDTO)
  dinos?: DinoDTO[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => PlayerDTO)
  players?: PlayerDTO[];
}

export class ServerData extends LiveMapDTO {
  lastUpdate: string;
}

// ClientMapDTO - for WebSocket broadcasts (no privateid for security!)
export class ClientMapDTO {
  @IsNotEmpty()
  @IsString()
  publicId: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  map: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(128)
  servername: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  serverclock: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => TribeDTO)
  tribes?: TribeDTO[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => DinoDTO)
  dinos?: DinoDTO[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => ClientPlayerDTO)
  players?: ClientPlayerDTO[];
}

export class MapDataBroadcastDTO {
  @IsNotEmpty()
  @IsString()
  publicId: string;

  @ValidateNested()
  @Type(() => ClientMapDTO)
  data: ClientMapDTO;
}
