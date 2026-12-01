// La organización y los canales de la cuenta de Buffer.

import { z } from "zod";

export const OrganizationsSchema = z.object({
  account: z.object({
    organizations: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
});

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

export type BufferOrganization = z.output<
  typeof OrganizationsSchema
>["account"]["organizations"][number];

export type BufferChannel = z.output<typeof ChannelsSchema>["channels"][number];
