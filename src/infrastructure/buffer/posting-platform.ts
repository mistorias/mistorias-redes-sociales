// Adaptador de Buffer para el puerto `PostingPlatform` de la aplicación:
// traduce redes a canales, borradores a posts y estados de Buffer a estados de
// la difusión (ADR 0003). Los canales se listan una vez al crearlo, porque
// pueden cambiar entre corridas pero no durante una.

import type { PostingPlatform } from "../../application/ports.ts";
import type { PostOutcome } from "../../domain/broadcast/draft.ts";
import type { BufferPost } from "./post.ts";
import type { BufferClient } from "./client-contract.ts";
import { networkChannels, SERVICE_OF } from "./channels.ts";
import { BufferError } from "./errors.ts";

// Buffer pide una fecha aun para un borrador. Esta queda lejos: si el borrador
// se olvidara, no llegaría a salir (un borrador no se publica).
const DRAFT_PLACEHOLDER_DAYS = 30;

// En la cola, a la espera de salir. `needs_approval` también: espera que
// alguien lo apruebe en Buffer.
const WAITING = new Set(["scheduled", "sending", "needs_approval"]);

const stateOf = ({ status }: BufferPost): PostOutcome["state"] => {
  if (status === "sent") return "difundido";
  if (status === "error") return "fallido";
  return WAITING.has(status) ? "agendado" : "desconocido";
};

const outcomeOf = (post: BufferPost): PostOutcome => {
  const state = stateOf(post);
  return {
    state,
    text: post.text,
    publishedAt: state === "difundido" ? post.sentAt : null,
    error: state === "fallido" ? post.errorMessage : null,
    platformStatus: post.status,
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
  const usable = networkChannels(
    await client.listChannels(organizationId),
  ).flatMap(({ network, channelId }) =>
    channelId === undefined ? [] : [{ network, id: channelId }],
  );
  const channelOf = new Map(usable.map(({ network, id }) => [network, id]));

  const placeholderDueAt = () =>
    new Date(
      now().getTime() + DRAFT_PLACEHOLDER_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();

  return {
    name: "Buffer",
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
