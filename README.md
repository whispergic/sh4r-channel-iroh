# sh4r-channel-iroh

[iroh](https://www.iroh.computer/) transport for `@whispergic/sh4r-channel`.

```ts
import { RelayMode } from "@number0/iroh";
import type { Envelope } from "@whispergic/sh4r-channel";
import { IrohChannelFactory } from "@whispergic/sh4r-channel-iroh";
import { JsonSerializer } from "@whispergic/sh4r-common";

const serializer = new JsonSerializer<Envelope>();
const server = await IrohChannelFactory.create(serializer); // relays disabled by default
const client = await IrohChannelFactory.create(serializer, RelayMode.defaultMode()); // n0 relays

const accepting = server.accept();
const channel = await client.connect(server.address()); // address = iroh endpoint ticket
await channel.send(new TextEncoder().encode("hello"));
const peer = await accepting;
```

- `IrohChannel extends BiChannel`: one QUIC connection with one bidirectional stream, ALPN
  `sh4r/channel/0`, framed as described in sh4r-channel's README.
- `accept()` resolves only after the connecting side has sent its first message (QUIC opens
  streams lazily).
- Runs on Bun and Node (Node-API binding `@number0/iroh`, prebuilt for Linux, macOS, Windows
  and Android).

## Development

```sh
bun install
bun test          # integration tests with real endpoints; the relay test needs internet
bun run typecheck
```

Dependencies come from `../sh4r-common` and `../sh4r-channel` (`file:` dependencies), so clone
the repos side by side. Run `bun install` again after changing them.
