// Shared DTOs for map data - used by both backend and frontend
// This file contains plain TypeScript interfaces (no class-validator)

export interface TribeDTO {
  tribeid: number;
  x_pos: number;
  y_pos: number;
  x_ue4: number;
  y_ue4: number;
  z_ue4: number;
  tribename: string;
  decayDestructionTime: number;
  lastInAllyRangeTime: number;
  elapsedTime: number;
}

export interface DinoDTO {
  class: string;
  x_pos: number;
  y_pos: number;
  x_ue4: number;
  y_ue4: number;
  z_ue4: number;
  id: number;
  level: number;
}

export interface PlayerDTO {
  steamid: string;
  x_pos: number;
  y_pos: number;
  x_ue4: number;
  y_ue4: number;
  z_ue4: number;
  playername: string;
  tribename: string;
}

// LiveMapDTO - used internally by backend, contains privateid for authentication
export interface LiveMapDTO {
  privateid: string;
  map: string;
  servername: string;
  serverclock: string;
  tribes?: TribeDTO[];
  dinos?: DinoDTO[];
  players: PlayerDTO[];
}

// Browser-safe player data uses an opaque playerId instead of a Steam ID.
export interface ClientPlayerDTO {
  playerId: string;
  x_pos: number;
  y_pos: number;
  x_ue4: number;
  y_ue4: number;
  z_ue4: number;
  playername: string;
  tribename: string;
}

// ClientMapDTO - what gets returned/broadcast to browsers (NO privateid or raw Steam IDs).
export interface ClientMapDTO {
  publicId: string;
  map: string;
  servername: string;
  serverclock: string;
  tribes?: TribeDTO[];
  dinos?: DinoDTO[];
  players?: ClientPlayerDTO[];
}

// Envelope sent by the backend when broadcasting live map updates.
export interface MapDataBroadcastDTO {
  publicId: string;
  data: ClientMapDTO;
}
