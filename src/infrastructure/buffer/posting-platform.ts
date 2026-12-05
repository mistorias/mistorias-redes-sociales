// Adaptador de Buffer para el puerto `PostingPlatform` de la aplicación:
// traduce redes a canales, borradores a posts y estados de Buffer a estados de
// la difusión (ADR 0003). Los canales se listan una vez al crearlo, porque
// pueden cambiar entre corridas pero no durante una.

import type { PostingPlatform } from "../../application/ports.ts";
import type { PostOutcome } from "../../domain/broadcast/draft.ts";
import type { Network } from "../../domain/proposal/proposal.ts";
import type { BufferPost } from "./post.ts";
import type { BufferClient } from "./client-contract.ts";
import type { Service } from "./draft.ts";
import { BufferError } from "./errors.ts";

const SERVICE_OF: ReadonlyMap<Network, Service> = new Map([
  ["x", "twitter"],
  ["facebook", "facebook"],
  ["instagram", "instagram"],
]);

const NETWORK_OF: ReadonlyMap<string, Network> = new Map(
  [...SERVICE_OF].map(([network, service]) => [service, network]),
);

// Buffer pide una fecha aun para un borrador. Esta queda lejos: si el borrador
// se olvidara, no llegaría a salir (un borrador no se publica).
const DRAFT_PLACEHOLDER_DAYS = 30;

const outcomeOf = (post: BufferPost): PostOutcome => {
  if (post.status === "sent") {
    return {
      state: "difundido",
      text: post.text,
      publishedAt: post.sentAt,
      error: null,
    };
  }
  if (post.status === "error") {
    return {
      state: "fallido",
      text: post.text,
      publishedAt: null,
      error: post.errorMessage,
    };
  }
  return {
    state: "agendado",
    text: post.text,
    publishedAt: null,
    error: null,
  };
};

export const createBufferPostingPlatform = async ({
  client,
  organizationId,
  now,
}: {
  readonly client: BufferClient;
  readonly organizationId: string;
  readonly now: () => Date;
}): Promise<PostingPlatform> => {
  const channels = await client.listChannels(organizationId);
  const usable = channels.flatMap((channel) => {
    const network = NETWORK_OF.get(channel.service);
    return network && !channel.isDisconnected && !channel.isLocked
      ? [{ network, id: channel.id }]
      : [];
  });
  const channelOf = new Map(usable.map(({ network, id }) => [network, id]));

  const placeholderDueAt = () =>
    new Date(
      now().getTime() + DRAFT_PLACEHOLDER_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();

  return {
    connectedNetworks: usable.map(({ network }) => network),

    createDraft: async ({ network, text, image }) => {
      const channelId = channelOf.get(network);
      const service = SERVICE_OF.get(network);
      if (channelId === undefined || service === undefined) {
        throw new BufferError(`There is no connected channel for ${network}`);
      }
      const post = await client.createDraft({
        channelId,
        service,
        text,
        dueAt: placeholderDueAt(),
        image,
      });
      return { network, reference: post.id, text: post.text };
    },

    readDraft: async (draft) => {
      const post = await client.getPost(draft.reference);
      return { ...draft, text: post.text };
    },

    schedule: async (draft, scheduledFor) => {
      await client.scheduleDraft({
        id: draft.reference,
        text: draft.text,
        dueAt: scheduledFor,
      });
    },

    discard: (draft) => client.deletePost(draft.reference),

    readOutcome: async (draft) =>
      outcomeOf(await client.getPost(draft.reference)),
  };
};
