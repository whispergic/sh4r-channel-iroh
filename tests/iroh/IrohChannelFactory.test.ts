import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { EndpointAddr, EndpointTicket, RelayMode } from "@number0/iroh";
import type { Envelope, IBiChannel } from "@whispergic/sh4r-channel";
import { JsonSerializer } from "@whispergic/sh4r-common";
import { IrohChannelFactory } from "../../src/iroh/IrohChannelFactory";

// Integration tests: real iroh endpoints and QUIC connections. The relay test needs internet.
setDefaultTimeout(60_000);

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes);

/** Address with only the endpoint id and its home relay: no direct addresses. */
const relayOnly = (address: string): string => {
  const addr = EndpointTicket.fromString(address).endpointAddr();
  return EndpointTicket.fromAddr(new EndpointAddr(addr.id(), addr.relayUrl(), [])).toString();
};

describe("IrohChannelFactory", () => {
  const factories: IrohChannelFactory[] = [];

  afterEach(async () => {
    await Promise.all(factories.splice(0).map((factory) => factory.close()));
  });

  /** Connects, sends the first message (QUIC needs it before accept() resolves) and accepts. */
  const openChannels = async (
    relayMode: RelayMode,
    firstMessage: string,
    toAddress: (address: string) => string = (address) => address,
  ): Promise<{ server: IBiChannel; client: IBiChannel }> => {
    const serializer = new JsonSerializer<Envelope>();
    const serverFactory = await IrohChannelFactory.create(serializer, relayMode);
    const clientFactory = await IrohChannelFactory.create(serializer, relayMode);
    factories.push(serverFactory, clientFactory);
    const accepting = serverFactory.accept();
    const client = await clientFactory.connect(toAddress(serverFactory.address()));
    await client.send(encode(firstMessage));
    const server = await accepting;
    if (server === undefined) {
      throw new Error("Server factory closed before a channel was accepted");
    }
    return { server, client };
  };

  describe("direct, relay disabled", () => {
    test("read() on the accepting side returns the message the connecting side sent", async () => {
      // Arrange
      const channels = await openChannels(RelayMode.disabled(), "hello");

      // Act
      const message = await channels.server.read();

      // Assert
      expect(decode(message)).toBe("hello");
    });

    test("read() on the connecting side returns the reply", async () => {
      // Arrange
      const channels = await openChannels(RelayMode.disabled(), "ping");
      await channels.server.read();
      await channels.server.send(encode("pong"));

      // Act
      const reply = await channels.client.read();

      // Assert
      expect(decode(reply)).toBe("pong");
    });

    test("read() returns messages in the order they were sent", async () => {
      // Arrange
      const channels = await openChannels(RelayMode.disabled(), "one");
      await channels.client.send(encode("two"));
      await channels.server.read();

      // Act
      const message = await channels.server.read();

      // Assert
      expect(decode(message)).toBe("two");
    });

    test("read() returns a message the peer sent right before it closed", async () => {
      // Arrange
      const channels = await openChannels(RelayMode.disabled(), "one");
      await channels.client.send(encode("last"));
      await channels.client.close();
      await channels.server.read();

      // Act
      const message = await channels.server.read();

      // Assert
      expect(decode(message)).toBe("last");
    });

    test("read() returns undefined after the peer closes", async () => {
      // Arrange
      const channels = await openChannels(RelayMode.disabled(), "hello");
      await channels.server.read();
      await channels.client.close();

      // Act
      const message = await channels.server.read();

      // Assert
      expect(message).toBeUndefined();
    });

    test("read() returns a 1 MiB message whole", async () => {
      // Arrange
      const big = "x".repeat(1024 * 1024);
      const channels = await openChannels(RelayMode.disabled(), "hello");
      await channels.server.read();
      // Larger than the QUIC stream window: send() completes only while the peer reads.
      const sending = channels.client.send(encode(big));

      // Act
      const message = await channels.server.read();

      // Assert
      expect(decode(message)).toBe(big);
      await expect(sending).resolves.toBeUndefined();
    });
  });

  describe("via the n0 public relay", () => {
    test("read() returns the message sent to a relay-only address", async () => {
      // Arrange
      const channels = await openChannels(RelayMode.defaultMode(), "hello via relay", relayOnly);

      // Act
      const message = await channels.server.read();

      // Assert
      expect(decode(message)).toBe("hello via relay");
    });
  });
});
