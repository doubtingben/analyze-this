# Vendored Chatto API types

Generated protobuf types (`*_pb.ts`) copied from
https://github.com/chattocorp/chatto `packages/api-types/src/chatto/` at tag
`v0.4.19` (byte-identical to `v0.4.16`, the server version currently deployed
at nixos-back-channel). Only the `chatto.api.v1` and `chatto.realtime.v1`
packages are vendored — the realtime WebSocket protocol needs binary protobuf
en/decoding, while plain Connect JSON calls are made with `fetch`.

Do not edit these files by hand. To upgrade after a server update, re-copy the
`_pb.ts` files from the matching release tag.
