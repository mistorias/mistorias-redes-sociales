// La forma de lo que Buffer responde a cada operación con posts. Una mutación
// devuelve el post, o un objeto con el mensaje de Buffer cuando la rechaza.

import { z } from "zod";
import { PostSchema } from "./post.ts";

const RejectionSchema = z.object({ message: z.string() });

export type Rejection = z.output<typeof RejectionSchema>;

export const CreatePostSchema = z.object({
  createPost: z.union([z.object({ post: PostSchema }), RejectionSchema]),
});

export const EditPostSchema = z.object({
  editPost: z.union([z.object({ post: PostSchema }), RejectionSchema]),
});

export const GetPostSchema = z.object({ post: PostSchema });

export const DeletePostSchema = z.object({
  deletePost: z.union([z.object({ id: z.string() }), RejectionSchema]),
});
