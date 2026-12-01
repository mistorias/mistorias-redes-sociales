// Los canales (redes conectadas) de la organización de Buffer.

import { z } from "zod";

export const ChannelsSchema = z.object({
  channels: z.array(
    z.object({
      id: z.string(),
      service: z.string(),
      isDisconnected: z.boolean(),
      isLocked: z.boolean(),
    }),
  ),
});

export type BufferChannel = z.output<typeof ChannelsSchema>["channels"][number];
