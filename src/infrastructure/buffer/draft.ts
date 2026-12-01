// Lo que hace falta para crear un borrador en una red y para pasarlo a
// agendado (ADR 0003).

export type Service = "twitter" | "facebook" | "instagram";

export type PostImage = { readonly url: string; readonly altText: string };

export type NewDraft = {
  readonly channelId: string;
  readonly service: Service;
  readonly text: string;
  readonly dueAt: string;
  readonly image: PostImage;
};

// El texto es el que se releyó del borrador en Buffer, por si alguien lo
// editó ahí.
export type DraftSchedule = {
  readonly id: string;
  readonly text: string;
  readonly dueAt: string;
};
