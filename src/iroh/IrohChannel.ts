import type { BiStream, Connection } from "@number0/iroh";
import { BiChannel, type Envelope } from "@whispergic/sh4r-channel";
import type { ISerializer } from "@whispergic/sh4r-common";

const READ_CHUNK_BYTES = 64 * 1024;

/** Channel over one iroh (QUIC) connection with one bidirectional stream. */
export class IrohChannel extends BiChannel {
  readonly #connection: Connection;
  readonly #stream: BiStream;

  constructor(connection: Connection, stream: BiStream, serializer: ISerializer<Envelope>) {
    super(serializer);
    this.#connection = connection;
    this.#stream = stream;
  }

  async close(): Promise<void> {
    await this.#stream.send.finish();
    // Resolves once the peer has received everything we sent.
    await this.#stream.send.stopped();
    this.#connection.close(0n, []);
  }

  protected async writeBytes(bytes: Uint8Array): Promise<void> {
    await this.#stream.send.writeAll(Array.from(bytes));
  }

  protected async readBytes(): Promise<Uint8Array | undefined> {
    const chunk = await this.#stream.recv.read(READ_CHUNK_BYTES);
    return chunk.length === 0 ? undefined : Uint8Array.from(chunk);
  }
}
