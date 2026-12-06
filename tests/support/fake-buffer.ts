// Un Buffer falso con estado para probar los jobs de punta a punta (ADR 0005):
// recuerda los posts que se crean, agendan y borran. La forma de cada post es
// la de las respuestas grabadas en el spike, con los campos que el código lee.

import { readFileSync } from "node:fs";
import type { FakeResponse, RecordedRequest } from "./fake-server.ts";

const CHANNELS = JSON.parse(
  readFileSync(new URL("../fixtures/buffer/channels.json", import.meta.url), {
    encoding: "utf8",
  }),
) as { data: { channels: { id: string; service: string }[] } };

export type FakePost = {
  id: string;
  channelId: string;
  channelService: string;
  // Un texto cualquiera, para probar también estados que Buffer agregue.
  status: string;
  text: string;
  dueAt: string | null;
  sentAt: string | null;
  error: { message: string } | null;
};

type Input = Record<string, unknown> & { id?: string };

export type FakeBuffer = {
  readonly posts: Map<string, FakePost>;
  // Las operaciones que llegaron, en orden, con el id del post si lo hay.
  readonly calls: readonly string[];
  // Hace que la llamada número `call` (desde 1) a `operation` sea rechazada.
  rejectCall: (operation: string, call: number) => void;
  // Desconecta el canal de un servicio de Buffer (`twitter`, `facebook`...).
  disconnect: (service: string) => void;
  handle: (request: RecordedRequest) => FakeResponse;
};

const operationOf = (request: RecordedRequest) => {
  const body = request.body as {
    query: string;
    variables: { input: Input };
  };
  const name = /(?:query|mutation) (\w+)/.exec(body.query)?.[1] ?? "";
  return { name, input: body.variables.input };
};

const FIELD_OF: Readonly<Record<string, string>> = {
  CreateDraft: "createPost",
  ScheduleDraft: "editPost",
  DeletePost: "deletePost",
};

export const startFakeBuffer = (): FakeBuffer => {
  const posts = new Map<string, FakePost>();
  const calls: string[] = [];
  const counts = new Map<string, number>();
  const rejections = new Set<string>();
  const disconnected = new Set<string>();
  let nextId = 1;

  const serviceOf = (channelId: string) =>
    CHANNELS.data.channels.find(({ id }) => id === channelId)?.service ?? "";

  const answer = (name: string, input: Input): FakeResponse => {
    switch (name) {
      case "ListChannels":
        return {
          body: {
            data: {
              channels: CHANNELS.data.channels.map((channel) => ({
                ...channel,
                isDisconnected: disconnected.has(channel.service),
              })),
            },
          },
        };
      case "CreateDraft": {
        const channelId = String(input["channelId"]);
        const post: FakePost = {
          id: `post-${nextId++}`,
          channelId,
          channelService: serviceOf(channelId),
          status: "draft",
          text: String(input["text"]),
          dueAt: String(input["dueAt"]),
          sentAt: null,
          error: null,
        };
        posts.set(post.id, post);
        return { body: { data: { createPost: { post } } } };
      }
      case "GetPost": {
        const post = posts.get(String(input.id));
        return post
          ? { body: { data: { post } } }
          : { body: { errors: [{ message: "Post not found" }] } };
      }
      case "ScheduleDraft": {
        const post = posts.get(String(input.id));
        if (!post) {
          return { body: { data: { editPost: { message: "Not found" } } } };
        }
        post.status = "scheduled";
        post.text = String(input["text"]);
        post.dueAt = String(input["dueAt"]);
        return { body: { data: { editPost: { post } } } };
      }
      case "DeletePost": {
        const id = String(input.id);
        if (!posts.delete(id)) {
          return { body: { data: { deletePost: { message: "Not found" } } } };
        }
        return { body: { data: { deletePost: { id } } } };
      }
      default:
        return { status: 500, body: {} };
    }
  };

  return {
    posts,
    calls,
    rejectCall: (operation, call) => {
      rejections.add(`${operation}#${call}`);
    },
    disconnect: (service) => {
      disconnected.add(service);
    },
    handle: (request) => {
      const { name, input } = operationOf(request);
      calls.push(input.id ? `${name} ${input.id}` : name);
      const count = (counts.get(name) ?? 0) + 1;
      counts.set(name, count);
      const field = FIELD_OF[name];
      if (field && rejections.has(`${name}#${count}`)) {
        return { body: { data: { [field]: { message: "Rejected" } } } };
      }
      return answer(name, input);
    },
  };
};
