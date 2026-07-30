# AnalyzeBot Agent

A chat agent that connects to a self-hosted [Chatto](https://docs.chatto.run) server, uses OpenRouter for LLM responses, and MCP servers for data access.

## Setup

1.  **Dependencies**: `npm install`
2.  **Configuration**: Copy `.env` and fill in details.
    ```env
    CHATTO_URL=http://nixos-back-channel:4000
    CHATTO_TOKEN=your_bot_bearer_token
    CHATTO_ROOM_ID=the_room_id_to_join
    # Optional: name users mention to address the bot; defaults to the bot
    # account's display name / login.
    # CHATTO_BOT_NAME=AnalyzeBot
    OPENROUTER_API_KEY=your_openrouter_api_key
    OPENROUTER_MODEL=google/gemini-2.0-flash-exp:free

    # GCP Auth (for Firestore MCP)
    # GOOGLE_APPLICATION_CREDENTIALS=/this-run/your-key.json
    # FIREBASE_STORAGE_BUCKET=your-app.appspot.com
    ```
3.  **Build**: `npm run build`
4.  **Run**: `npm start`

## Chatto Integration

The agent talks to Chatto over two surfaces:

- **Realtime WebSocket** (`/api/realtime`): binary protobuf frames from the
  `chatto.realtime.v1` package. The agent sends a `hello` with its bearer
  token, subscribes to events, and reacts to `message_posted` events in the
  configured room. Heartbeats are watched and the connection reconnects with
  backoff (honoring server-provided retry hints).
- **ConnectRPC JSON** (`/api/connect/chatto.api.v1.*`): used to hydrate posted
  messages (`MessageService/GetMessage`), send replies
  (`MessageService/CreateMessage`), resolve users, and seed recent room
  history at startup (`RoomService/GetRoomEvents`).

Generated protobuf types are vendored under `src/gen/` — see
`src/gen/README.md` for the pinned upstream version and how to update them.

Behavior:

- Every message in the configured room is kept in a rolling history window
  (seeded from the room timeline at startup) for LLM context.
- The bot replies when a message mentions its name (display name, login, or
  `CHATTO_BOT_NAME`), and answers in-thread when the mention was in a thread.
- Direct messages are always answered — no mention needed. Each DM room keeps
  its own history window, seeded from the room timeline on first contact.
- Replies reference the original message via `in_reply_to`.
- The bot's own messages are ignored when they echo back on the event stream.
- While the realtime stream is connected the bot refreshes its presence
  (`MyAccountService/UpdatePresence`) every 60s so it shows as online.

### Docker Authentication (GCP)
If using the Firestore MCP server in Docker, you must provide service account credentials. 
1. Place your service account JSON in the project root.
2. In your `.env`, set the path **relative to the container mount**:
   ```env
   GOOGLE_APPLICATION_CREDENTIALS=/this-run/keys.json
   ```
3. Run the container with a volume mapping:
   ```bash
   docker run --env-file .env -v $(pwd):/this-run ghcr.io/doubtingben/back-channel/agent:latest
   ```

## MCP Server Configuration

The agent supports multiple MCP servers with different transport types. Configure via a JSON file or environment variable.

### Option 1: Config File (Recommended)

Set `MCP_CONFIG_FILE` to point to a JSON configuration file:

```env
MCP_CONFIG_FILE=./mcp-config.json
```

Example `mcp-config.json`:

```json
{
  "servers": {
    "firebase": {
      "type": "sse",
      "url": "http://localhost:3000/sse"
    },
    "filesystem": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/dir"]
    },
    "sqlite": {
      "type": "stdio",
      "command": "uvx",
      "args": ["mcp-server-sqlite", "--db-path", "./data.db"]
    }
  }
}
```

### Option 2: Legacy Single URL

For backwards compatibility, you can still use a single SSE server via environment variable:

```env
MCP_SERVER_URL=http://localhost:3000/sse
```

### Server Types

#### SSE (Server-Sent Events)

For HTTP-based MCP servers:

```json
{
  "type": "sse",
  "url": "http://localhost:3000/sse"
}
```

#### Stdio (Command-based)

For file-based/command MCP servers that communicate via stdin/stdout:

```json
{
  "type": "stdio",
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path"],
  "env": {
    "OPTIONAL_ENV_VAR": "value"
  }
}
```

## Features

- Connects to a self-hosted Chatto server (realtime WebSocket + ConnectRPC).
- Watches one configured room and keeps a rolling history window for context.
- Listens for messages addressing the bot and replies in-room (or in-thread).
- Answers direct messages without requiring a mention, and reports itself
  online via periodic presence updates.
- Supports multiple MCP servers (SSE and stdio transports).
- Prefixes tool names with server name when multiple servers are configured.
- Includes local host tools for deployment, version checks, and journald log inspection.
- Powered by OpenRouter-compatible chat completions.

## Local Host Tools

When deployed through the NixOS flake, the agent also exposes a local `get_service_logs` tool for reading recent journald logs from the host.

Supported targets:

- `backend`
- `worker`
- `worker_manager`
- `worker_analysis`
- `worker_normalization`
- `worker_follow_up`
- `worker_podcast_audio`

Parameters:

- `target` (required): service group or specific unit to inspect
- `lines` (optional): number of recent lines to return, default `100`, max `500`
- `since` (optional): journald-compatible time bound such as `15 minutes ago`
- `grep` (optional): `journalctl --grep` pattern for server-side filtering

Deployment requirement:

- the `analyze-agent` system user must have access to `journalctl`, and membership in `systemd-journal` so it can read logs without sudo
