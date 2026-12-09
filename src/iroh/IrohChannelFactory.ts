import { Endpoint, EndpointTicket, RelayMode } from "@number0/iroh";
import type { Envelope, IBiChannel, IBiChannelFactory } from "@whispergic/sh4r-channel";
import type { ISerializer } from "@whispergic/sh4r-common";
import { IrohChannel } from "./IrohChannel";

const ALPN = Array.from(new TextEncoder().encode("sh4r/channel/0"));

/**
 * Channel factory on one iroh endpoint. Addresses are iroh endpoint tickets.
 * QUIC opens a stream lazily: accept() resolves only after the connecting side has sent its
 * first message.
 */
export class IrohChannelFactory implements IBiChannelFactory {
  readonly #endpoint: Endpoint;
  readonly #serializer: ISerializer<Envelope>;

  private constructor(endpoint: Endpoint, serializer: ISerializer<Envelope>) {
    this.#endpoint = endpoint;
    this.#serializer = serializer;
  }

  /** Binds an endpoint. With relays, waits until it has a home relay, so address() includes it. */
  static async create(
    serializer: ISerializer<Envelope>,
    relayMode: RelayMode = RelayMode.disabled(),
  ): Promise<IrohChannelFactory> {
    const builder = Endpoint.builder();
    builder.applyN0();
    builder.relayMode(relayMode);
    builder.alpns([ALPN]);
    const endpoint = await builder.bind();
    if (!relayMode.relayMap().isEmpty()) {
      await endpoint.online();
    }
    return new IrohChannelFactory(endpoint, serializer);
  }

  address(): string {
    return EndpointTicket.fromAddr(this.#endpoint.addr()).toString();
  }

  async connect(address: string): Promise<IBiChannel> {
    const target = EndpointTicket.fromString(address).endpointAddr();
    const connection = await this.#endpoint.connect(target, ALPN);
    const stream = await connection.openBi();
    return new IrohChannel(connection, stream, this.#serializer);
  }

  async accept(): Promise<IBiChannel | undefined> {
    const incoming = await this.#endpoint.acceptNext();
    if (incoming === null) {
      return undefined;
    }
    const accepting = await incoming.accept();
    const connection = await accepting.connect();
    const stream = await connection.acceptBi();
    return new IrohChannel(connection, stream, this.#serializer);
  }

  close(): Promise<void> {
    return this.#endpoint.close();
  }
}
