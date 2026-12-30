# Live Map Marker Updates via WebSocket

This document describes the implementation of live map marker updates using WebSocket connections.

## Security Note: Private ID Protection

**Security guarantees:** The `privateid` and raw Steam IDs are never sent to the browser.

- `privateid` is used only to authenticate game-server updates via `POST /servers/data` and remains server-side.
- Browser map DTOs contain a public `publicId` and stable HMAC-derived `playerId` pseudonyms instead of Steam IDs.
- Player names and precise positions remain public to support shareable maps; treat them as public data.

## Architecture

```
+----------------+      WebSocket       +------------------+
|                | <------------------> |                  |
|  Gameserver    |      HTTP POST       |     Frontend     |
| (data source)  |      /servers/data   |   (Browser)      |
|                |                      |                  |
+-------+--------+                      +--------+---------+
        |                                        |
        | HTTP POST (data with privateid)        | WebSocket (broadcast)
        |                                        |
        v                                        v
+-------+-------------------------------------------------+---------+
|                         Backend                                       |
|                                                                       |
|  +----------------+      +----------------+      +----------------+   |
|  | EventGateway   | <--> | ServerService  | <--> | Socket.IO Room |
|  | (WebSocket)    |      |                |      | (per server)   |
|  +----------------+      +----------------+      +----------------+   |
|                                                                       |
+-----------------------------------------------------------------------+
```

## DTO Architecture

### Frontend DTOs (`shared/map.dto.ts`)
Plain TypeScript interfaces used by the frontend:
- `TribeDTO`, `DinoDTO`, `PlayerDTO`, `LiveMapDTO` - Ingest/server data structure
- `ClientPlayerDTO`, `ClientMapDTO` - Browser-safe projection (no privateid or raw Steam IDs)

### Backend DTOs (`api/src/server/dto/server.dto.ts`)
Backend DTOs with class-validator decorators:
- Same structure as frontend DTOs
- Includes validation decorators (`@IsString`, `@IsNumber`, etc.)
- Class-transformer decorators (`@Transform`, `@Type`) for request/response handling
- **`ClientMapDTO` / `ClientPlayerDTO`** - Browser-safe projection (no privateid or raw Steam IDs)
- **`LiveMapDTO`** - Ingest payload (includes privateid for auth)

> **IMPORTANT**: When modifying DTOs in `shared/map.dto.ts`, update the backend `server.dto.ts` to match the structure!

## Key Changes

### 1. Backend (`api/src/`)

#### `api/src/event/event.gateway.ts`
- Added `broadcastMapData(publicId, data)` method
- Uses Socket.IO rooms: `server:${publicId}`
- Clients join the room when requesting map data
- Broadcast sends updates to all subscribers of a specific server
- **DOES NOT include `privateid` in broadcast**

#### `api/src/server/server.service.ts`
- `processData()` now returns `{ success, publicId }`
- Calls `broadcastMapData()` after storing data
- Creates an explicit browser-safe `ClientMapDTO` with the server's `publicId`
- Replaces raw Steam IDs with stable HMAC-derived `playerId` values; neither raw Steam IDs nor `privateid` are broadcast

### 2. Frontend (`ui/src/`)

#### `ui/src/_custom/ws/socket.ts`
- Maintains the shared Socket.IO connection state
- `EventService` handles mapdata events to avoid logging full live player payloads

#### `ui/src/_custom/event/event.service.ts`
- Updated to handle broadcast format: `{ publicId, data: ClientMapDTO }`
- Handles both old (string) and new (object) format for backward compatibility

#### `ui/src/_custom/event/event.interface.ts`
- Updated `Events` type to use `ClientMapDTO`
- `mapdata` event now expects: `{ publicId: string; data: ClientMapDTO }`

#### `ui/src/_custom/service/map/dto/map.dto.ts`
- Updated to use shared DTOs
- Exports `ClientMapDTO` for browser use

#### `ui/src/_custom/views/pages/Map.vue`
- Updated event handler to check if `publicId` matches current map
- Only updates markers for the currently viewed map

### 3. Shared DTOs (`shared/`)

`shared/index.ts` and `shared/map.dto.ts` are the source files to keep in Git. The JavaScript, declaration, and source-map files sometimes emitted by `tsc` are generated artifacts and are not needed by either image build. Both Docker builds use the repository root as their context and copy `shared/` into the matching workspace path so the `@shared/*` aliases resolve.

#### `shared/map.dto.ts`
```typescript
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

// ClientMapDTO - browser-safe map projection (NO privateid or raw Steam IDs)
export interface ClientPlayerDTO {
  playerId: string; // Stable HMAC pseudonym, not the raw Steam ID
  // Position and display fields omitted here for brevity
}

export interface ClientMapDTO {
  publicId: string;
  map: string;
  servername: string;
  serverclock: string;
  tribes?: TribeDTO[];
  dinos?: DinoDTO[];
  players?: ClientPlayerDTO[];
}
```

## Broadcast Format (SECURE - No privateid)

When backend sends a broadcast, it uses this format:

```typescript
{
  publicId: "abc-123-def-456",  // Server identifier (SAFE for browser)
  data: {
    publicId: "abc-123-def-456",  // Copied for convenience
    map: "ScorchedEarth",
    servername: "My Server",
    serverclock: "2023-12-25T12:00:00Z",
    tribes: [
      {
        tribeid: 1,
        x_pos: 50,
        y_pos: 50,
        x_ue4: 123.45,
        y_ue4: 678.90,
        z_ue4: 123.45,
        tribename: "The Winners",
        decayDestructionTime: 123456,
        lastInAllyRangeTime: 123456,
        elapsedTime: 123456
      }
    ],
    dinos: [...],
    players: [
      {
        playerId: "opaque-stable-player-id",
        x_pos: 51,
        y_pos: 51,
        x_ue4: 124.45,
        y_ue4: 679.90,
        z_ue4: 124.45,
        playername: "Player1",
        tribename: "The Winners"
      }
    ]
  }
}
```

## How It Works

1. **Game Server sends data** to `POST /servers/data` with `privateid` in body
2. **Backend validates** `privateid` against stored servers
3. **Backend stores data** in `ServerService.serverData` Map
4. **Backend creates ClientMapDTO** with `publicId` (not `privateid`)
5. **Backend broadcasts** using `broadcastMapData(publicId, clientData)`
6. **Socket.IO emits** to room `server:${publicId}` (all subscribers)
7. **Frontend receives** broadcast via WebSocket
8. **Frontend updates markers** via `mapService.updateMarkers()`

## Client Subscription

Clients subscribe to server updates in two ways:

1. **Explicit request**: Client calls `es.requestMapData(publicId)` on mount
2. **Automatic join**: When client requests mapdata, backend joins them to the room

## Testing

### Backend

```bash
# Start backend
cd api
npm run start

# Check logs for broadcast messages
# Look for: "Broadcasting mapdata for server: <publicId>"
```

### Frontend

```bash
# Start frontend
cd ui
npm run dev

# Open a live-map page and verify that subscribed markers update.
# The client intentionally avoids logging full live-player payloads.
```

### Send test data (with privateid for auth)

```bash
curl -X POST http://localhost:3000/servers/data \
  -H "Content-Type: application/json" \
  -d '{
    "privateid": "your-private-id",
    "map": "ScorchedEarth",
    "servername": "Test Server",
    "serverclock": "2023-12-25T12:00:00Z",
    "players": [
      {
        "steamid": "7654321",
        "x_pos": 50,
        "y_pos": 50,
        "x_ue4": 123.45,
        "y_ue4": 678.90,
        "z_ue4": 123.45,
        "playername": "Test Player",
        "tribename": "Test Tribe"
      }
    ],
    "tribes": [],
    "dinos": []
  }'
```

Open the map page for the server and verify that markers move after the update is accepted.

## Files Modified

### Backend (4 files)
- `api/src/event/event.gateway.ts` - Added room-based broadcasting (NO privateid!)
- `api/src/server/server.service.ts` - Call broadcast after processData
- `api/src/server/dto/server.dto.ts` - Added ClientMapDTO

### Frontend (6 files)
- `ui/src/_custom/ws/socket.ts` - Added broadcast handlers
- `ui/src/_custom/event/event.service.ts` - Updated event handling
- `ui/src/_custom/event/event.interface.ts` - Updated types
- `ui/src/_custom/service/map/dto/map.dto.ts` - Updated to use shared DTOs
- `ui/src/_custom/views/pages/Map.vue` - Updated to filter by publicId

### New (2 files)
- `shared/map.dto.ts` - Shared DTOs with ClientMapDTO
- `shared/index.ts` - Re-exports
- `docs/live-map-updates.md` - Live-map architecture and implementation notes

## Security Summary

| Item | Sent to Gameserver | Sent to Browser |
|------|-------------------|-----------------|
| `privateid` | YES (authentication) | NO ❌ |
| Raw `steamid` | YES (source data) | NO ❌ |
| Opaque `playerId` | NO | YES ✅ |
| `publicId` | NO | YES ✅ |
| Map data (player names/positions, tribes, dinos) | NO | YES ✅ |

The `privateid` is used only to authenticate game-server updates and is never exposed in public map data. Raw Steam IDs are replaced with stable HMAC pseudonyms keyed by the server's private ID. Player names and positions remain public to support shareable live maps; treat them as public data.

## When Modifying DTOs

When you need to add/modify properties in DTOs:

1. **Update `shared/map.dto.ts`** first (single source of truth for structure)
2. **Update `api/src/server/dto/server.dto.ts`** to match the structure:
   - Add decorators to the class version
   - Update `ClientMapDTO` to not include `privateid`
3. **Rebuild both backend and frontend** to catch type errors
