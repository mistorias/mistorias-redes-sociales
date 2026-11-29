import { describe, expect, it } from "vitest";
import type { StoryFeedItem } from "../src/feed/story-feed.ts";
import {
  ProposalError,
  buildProposal,
  proposalPath,
} from "../src/proposal/proposal.ts";

// Datos de entrada con nombre. Lo que se espera de ellos se escribe literal en
// cada test, sin reconstruirlo con estas constantes.
const SLUG =
  "2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo";
const SUMMARY =
  "Al aula de Ruth, en Piura, el viento le voló una plancha, y su clase de matemática fue medir el techo con wincha y Pitágoras. La plata llega en diciembre, si todo sale bien.";
const STORY_URL =
  "https://mistorias.pe/historias/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo/";

const story = (overrides?: Partial<StoryFeedItem>): StoryFeedItem => ({
  id: SLUG,
  url: STORY_URL,
  summary: SUMMARY,
  datePublished: "2026-11-19T00:00:00.000Z",
  image: "https://mistorias.pe/_astro/principal.abc.jpg",
  imageAlt: "Una alumna mide el techo del aula con una wincha",
  leadNewsTitle:
    "Cuatro regiones del norte adelantan el cierre escolar por El Niño",
  themes: ["fenomeno-el-nino", "infraestructura-educativa", "piura"],
  ...overrides,
});

describe("buildProposal", () => {
  it("arma Facebook e Instagram con la misma plantilla y su propio UTM", () => {
    const { proposal } = buildProposal(story());

    expect(proposal.posts[0]).toEqual({
      network: "facebook",
      text:
        "Al aula de Ruth, en Piura, el viento le voló una plancha, y su clase de matemática fue medir el techo con wincha y Pitágoras. La plata llega en diciembre, si todo sale bien.\n\n" +
        "🤩 Ya está disponible la última historia en https://mistorias.pe/historias/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo/?utm_source=facebook&utm_medium=social&utm_campaign=2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo\n\n" +
        "➡️ Noticia de la semana: Cuatro regiones del norte adelantan el cierre escolar por El Niño\n\n" +
        "#fenomenoElNino #infraestructuraEducativa",
      url: "https://mistorias.pe/historias/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo/?utm_source=facebook&utm_medium=social&utm_campaign=2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo",
      utmCampaign:
        "2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo",
    });
    expect(proposal.posts[1]).toEqual({
      network: "instagram",
      text:
        "Al aula de Ruth, en Piura, el viento le voló una plancha, y su clase de matemática fue medir el techo con wincha y Pitágoras. La plata llega en diciembre, si todo sale bien.\n\n" +
        "🤩 Ya está disponible la última historia en https://mistorias.pe/historias/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo/?utm_source=instagram&utm_medium=social&utm_campaign=2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo\n\n" +
        "➡️ Noticia de la semana: Cuatro regiones del norte adelantan el cierre escolar por El Niño\n\n" +
        "#fenomenoElNino #infraestructuraEducativa",
      url: "https://mistorias.pe/historias/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo/?utm_source=instagram&utm_medium=social&utm_campaign=2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo",
      utmCampaign:
        "2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo",
    });
  });

  it("arma X sin la noticia, sin líneas en blanco y solo con los hashtags que caben", () => {
    // Con los dos hashtags suma 283 según X; con el primero, 257.
    const { proposal } = buildProposal(story());

    expect(proposal.posts[2]).toEqual({
      network: "x",
      text:
        "Al aula de Ruth, en Piura, el viento le voló una plancha, y su clase de matemática fue medir el techo con wincha y Pitágoras. La plata llega en diciembre, si todo sale bien.\n" +
        "🤩 Ya está disponible la última historia en https://mistorias.pe/historias/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo/?utm_source=x&utm_medium=social&utm_campaign=2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo\n" +
        "#fenomenoElNino",
      url: "https://mistorias.pe/historias/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo/?utm_source=x&utm_medium=social&utm_campaign=2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo",
      utmCampaign:
        "2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo",
    });
  });

  it("en X va el segundo hashtag si el primero no cabe y el segundo sí", () => {
    const { proposal } = buildProposal(
      story({
        themes: ["infraestructura-educativa-rural-del-norte-peruano", "piura"],
      }),
    );

    expect(proposal.posts[2]?.text).toBe(
      "Al aula de Ruth, en Piura, el viento le voló una plancha, y su clase de matemática fue medir el techo con wincha y Pitágoras. La plata llega en diciembre, si todo sale bien.\n" +
        "🤩 Ya está disponible la última historia en https://mistorias.pe/historias/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo/?utm_source=x&utm_medium=social&utm_campaign=2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo\n" +
        "#piura",
    );
  });

  it("en X no va ningún hashtag si ninguno cabe", () => {
    const { proposal } = buildProposal(
      story({
        themes: [
          "infraestructura-educativa-rural-del-norte-peruano",
          "calendario-escolar-adelantado-por-el-fenomeno-el-nino",
        ],
      }),
    );

    expect(proposal.posts[2]?.text).toBe(
      "Al aula de Ruth, en Piura, el viento le voló una plancha, y su clase de matemática fue medir el techo con wincha y Pitágoras. La plata llega en diciembre, si todo sale bien.\n" +
        "🤩 Ya está disponible la última historia en https://mistorias.pe/historias/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo/?utm_source=x&utm_medium=social&utm_campaign=2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo",
    );
  });

  it("sin temas válidos, Facebook no lleva la línea de hashtags", () => {
    const { proposal, rejectedThemes } = buildProposal(
      story({ themes: ["2026"] }),
    );

    expect(proposal.posts[0]?.text).toBe(
      "Al aula de Ruth, en Piura, el viento le voló una plancha, y su clase de matemática fue medir el techo con wincha y Pitágoras. La plata llega en diciembre, si todo sale bien.\n\n" +
        "🤩 Ya está disponible la última historia en https://mistorias.pe/historias/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo/?utm_source=facebook&utm_medium=social&utm_campaign=2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo\n\n" +
        "➡️ Noticia de la semana: Cuatro regiones del norte adelantan el cierre escolar por El Niño",
    );
    expect(rejectedThemes).toEqual(["2026"]);
  });

  it("guarda la imagen publicada y su texto alternativo", () => {
    const { proposal } = buildProposal(story());

    expect(proposal.story).toBe(
      "2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo",
    );
    expect(proposal.image).toEqual({
      url: "https://mistorias.pe/_astro/principal.abc.jpg",
      altText: "Una alumna mide el techo del aula con una wincha",
    });
  });

  it("falla con todos los motivos si faltan la imagen y la noticia", () => {
    const build = () =>
      buildProposal(
        story({
          image: undefined,
          imageAlt: undefined,
          leadNewsTitle: undefined,
        }),
      );

    expect(build).toThrow(ProposalError);
    expect(build).toThrow(
      "Cannot propose 2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo: the feed has no image; " +
        "the feed has no image alt text (_mistorias.imageAlt); " +
        "the feed has no lead news title (_mistorias.primeraNoticia)",
    );
  });

  it("falla si el texto de X pasa de 280 aun sin hashtags", () => {
    expect(() => buildProposal(story({ summary: "a".repeat(240) }))).toThrow(
      "Cannot propose 2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo: the X text is 308 characters long, over 280",
    );
  });
});

describe("proposalPath", () => {
  it("es difusiones/<slug>.json", () => {
    expect(
      proposalPath(
        "2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo",
      ),
    ).toBe(
      "difusiones/2026-11-19-la-ultima-clase-de-matematica-de-ruth-fue-medir-el-techo-que-se-volo.json",
    );
  });
});
