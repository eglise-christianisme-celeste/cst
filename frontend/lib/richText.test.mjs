// Tests de lib/richText.ts : `npm test` (lanceur intégré de Node 22, sans dépendance).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseInline, parseRichText, richTextLength } from "./richText.ts";

const text = (value) => ({ type: "text", text: value });
const br = { type: "break" };
const web = (href, value = href) => ({ type: "link", kind: "web", href, text: value });

describe("paragraphes et retours à la ligne", () => {
  it("sépare les paragraphes saisis au back-office (\\r\\n)", () => {
    assert.deepEqual(parseRichText("Premier.\r\n\r\nSecond."), [
      { type: "paragraph", content: [text("Premier.")] },
      { type: "paragraph", content: [text("Second.")] },
    ]);
  });

  it("garde un simple retour à la ligne dans le paragraphe", () => {
    assert.deepEqual(parseRichText("Ligne 1\r\nLigne 2\nLigne 3"), [
      { type: "paragraph", content: [text("Ligne 1"), br, text("Ligne 2"), br, text("Ligne 3")] },
    ]);
  });

  it("ignore les lignes vides en trop et les espaces de fin", () => {
    assert.deepEqual(parseRichText("\r\n\r\n  A  \r\n\r\n\r\n\r\nB\t\r\n"), [
      { type: "paragraph", content: [text("A")] },
      { type: "paragraph", content: [text("B")] },
    ]);
  });

  it("rend une liste vide pour un contenu absent", () => {
    assert.deepEqual(parseRichText(""), []);
    assert.deepEqual(parseRichText(null), []);
    assert.deepEqual(parseRichText(undefined), []);
    assert.deepEqual(parseRichText("\r\n \r\n"), []);
  });
});

describe("listes", () => {
  it("regroupe une liste numérotée dont les éléments sont séparés par des lignes vides", () => {
    const blocks = parseRichText(
      "Trois sous-thèmes :\r\n\r\n1. État des lieux ;\r\n\r\n2. Responsabilité ;\r\n\r\n3. Conditions.",
    );
    assert.deepEqual(blocks, [
      { type: "paragraph", content: [text("Trois sous-thèmes :")] },
      {
        type: "list",
        ordered: true,
        start: 1,
        items: [[text("État des lieux ;")], [text("Responsabilité ;")], [text("Conditions.")]],
      },
    ]);
  });

  it("garde le premier numéro saisi et accepte « 1) »", () => {
    const [list] = parseRichText("3) Trois\n4) Quatre");
    assert.equal(list.type, "list");
    assert.equal(list.ordered, true);
    assert.equal(list.start, 3);
    assert.equal(list.items.length, 2);
  });

  it("ouvre une nouvelle liste quand la numérotation repart à 1", () => {
    const blocks = parseRichText("1. A\n2. B\n\n1. C");
    assert.equal(blocks.length, 2);
    assert.deepEqual(blocks.map((block) => block.items.length), [2, 1]);
  });

  it("reconnaît les puces -, –, •, * et ne mélange pas puces et numéros", () => {
    const blocks = parseRichText("- un\r\n– deux\r\n• trois\r\n* quatre\r\n1. numéro");
    assert.equal(blocks.length, 2);
    assert.equal(blocks[0].ordered, false);
    assert.equal(blocks[0].items.length, 4);
    assert.equal(blocks[1].ordered, true);
  });

  it("prolonge un élément par la ligne qui le suit, sans ligne vide", () => {
    assert.deepEqual(parseRichText("- début\r\nsuite"), [
      { type: "list", ordered: false, items: [[text("début"), br, text("suite")]] },
    ]);
  });

  it("ferme la liste avant un paragraphe ordinaire", () => {
    const blocks = parseRichText("- un\n\nTexte.");
    assert.deepEqual(blocks.map((block) => block.type), ["list", "paragraph"]);
  });

  it("ne prend pas un nombre ordinaire ou un tiret collé pour une liste", () => {
    const blocks = parseRichText("2026 sera une année.\n\n-10 % sur tout.\n\n22 et 23 décembre.");
    assert.deepEqual(blocks.map((block) => block.type), ["paragraph", "paragraph", "paragraph"]);
  });
});

describe("intertitres et citations", () => {
  it("reconnaît #, ## et ###", () => {
    const blocks = parseRichText("# Un\n## Deux\n### Trois");
    assert.deepEqual(
      blocks.map((block) => [block.type, block.level]),
      [
        ["heading", 2],
        ["heading", 2],
        ["heading", 3],
      ],
    );
  });

  it("fait d'une ligne seule en majuscules un intertitre", () => {
    const [heading, paragraph] = parseRichText("INSCRIPTION DES DÉLÉGATIONS\r\n\r\nChaque diocèse…");
    assert.deepEqual(heading, {
      type: "heading",
      level: 2,
      content: [text("INSCRIPTION DES DÉLÉGATIONS")],
    });
    assert.equal(paragraph.type, "paragraph");
  });

  it("laisse en paragraphe les majuscules qui ne sont pas un intertitre", () => {
    const cases = [
      "CST / CSMO",
      "VOIR WWW.ECC.BJ",
      "N° 194",
      "UNE LIGNE\nPUIS UNE AUTRE",
      "Une phrase normale.",
      "A".repeat(91),
    ];
    for (const value of cases) {
      assert.equal(parseRichText(value)[0].type, "paragraph", value);
    }
  });

  it("regroupe les lignes « > » en une citation", () => {
    assert.deepEqual(parseRichText("> Que chacun donne\n> avec joie.\n\nSuite."), [
      { type: "quote", content: [text("Que chacun donne"), br, text("avec joie.")] },
      { type: "paragraph", content: [text("Suite.")] },
    ]);
  });

  it("n'affiche pas une citation vide", () => {
    assert.deepEqual(parseRichText(">\n>   "), []);
  });
});

describe("gras, italique et liens", () => {
  it("met en gras et en italique, liens compris", () => {
    assert.deepEqual(parseInline("Date **limite** : *lundi* **https://forms.gle/abc**"), [
      text("Date "),
      { type: "strong", children: [text("limite")] },
      text(" : "),
      { type: "em", children: [text("lundi")] },
      text(" "),
      { type: "strong", children: [web("https://forms.gle/abc")] },
    ]);
  });

  it("laisse les astérisques isolées", () => {
    assert.deepEqual(parseInline("5 * 3 * 2 et ** rien **"), [text("5 * 3 * 2 et ** rien **")]);
  });

  it("retire la ponctuation finale d'une adresse", () => {
    assert.deepEqual(parseInline("Formulaire : https://forms.gle/xHhkweXNekTpdpHcA."), [
      text("Formulaire : "),
      web("https://forms.gle/xHhkweXNekTpdpHcA"),
      text("."),
    ]);
    assert.deepEqual(parseInline("(voir https://ecc.bj/a)"), [
      text("(voir "),
      web("https://ecc.bj/a"),
      text(")"),
    ]);
    assert.deepEqual(parseInline("https://fr.wikipedia.org/wiki/Bénin_(pays)"), [
      web("https://fr.wikipedia.org/wiki/Bénin_(pays)"),
    ]);
  });

  it("reconnaît www. et les domaines nus courants", () => {
    assert.deepEqual(parseInline("Sur pelerinage.ecc.bj/dons, ou www.ecc.bj."), [
      text("Sur "),
      web("https://pelerinage.ecc.bj/dons", "pelerinage.ecc.bj/dons"),
      text(", ou "),
      web("https://www.ecc.bj", "www.ecc.bj"),
      text("."),
    ]);
  });

  it("reconnaît les adresses e-mail", () => {
    assert.deepEqual(parseInline("Écrire à contact-pelerinage@ecc.bj – merci"), [
      text("Écrire à "),
      { type: "link", kind: "email", href: "mailto:contact-pelerinage@ecc.bj", text: "contact-pelerinage@ecc.bj" },
      text(" – merci"),
    ]);
  });

  it("ne transforme pas en lien ce qui n'est pas une adresse", () => {
    const cases = [
      "lettre.pdf",
      "Node.js",
      "2 Corinthiens 9.7",
      "Next 15.5.28",
      "M.me Dupont",
      "chemin/ecc.bj",
      "https://",
      "N° 194/26/ECC/SS",
    ];
    for (const value of cases) {
      assert.deepEqual(parseInline(value), [text(value)], value);
    }
  });

  it("n'interprète jamais de HTML ni de lien javascript:", () => {
    const value = '<script>alert(1)</script> <a href="x">y</a> javascript:alert(1) [clic](javascript:alert(1))';
    const nodes = parseInline(value);
    assert.deepEqual(nodes, [text(value)]);
    const links = parseRichText(`${value}\n\nhttps://ecc.bj`).flatMap((block) =>
      block.content.filter((node) => node.type === "link"),
    );
    assert.deepEqual(links.map((link) => link.href), ["https://ecc.bj"]);
  });

  it("ne produit que des liens https, http ou mailto", () => {
    const blocks = parseRichText(
      "http://a.bj https://b.org www.c.com d.fr x@y.bj ftp://e.bj data:text/html,x vbscript:x",
    );
    const hrefs = blocks[0].content.filter((node) => node.type === "link").map((node) => node.href);
    assert.ok(hrefs.length >= 5);
    for (const href of hrefs) {
      assert.match(href, /^(https?:\/\/|mailto:)/);
    }
  });
});

describe("contenu réel du 14/12/2026", () => {
  it("met en forme l'actualité du synode telle que saisie au back-office", () => {
    const content = [
      "Par lettre n° 194/26 du 24 novembre 2026 adressée à tous les Chefs de Diocèses, le Saint-Siège annonce le synode.",
      "Thème : « Le processus de réunification de l'Église du Christianisme Céleste : le rôle du Siège Suprême ».",
      "Trois sous-thèmes alimenteront les réflexions :",
      "1. État des lieux ;",
      "2. Responsabilité du Siège Suprême dans la mise en œuvre des réformes ;",
      "3. Conditions de réussite du processus.",
      "INSCRIPTION DES DÉLÉGATIONS",
      "Chaque diocèse inscrit sa délégation en ligne, une seule fois, par le formulaire suivant :",
      "https://forms.gle/xHhkweXNekTpdpHcA",
      "La lettre officielle du Saint-Siège est jointe à cette actualité.",
    ].join("\r\n\r\n");

    const blocks = parseRichText(content);
    assert.deepEqual(
      blocks.map((block) => block.type),
      ["paragraph", "paragraph", "paragraph", "list", "heading", "paragraph", "paragraph", "paragraph"],
    );
    assert.equal(blocks[3].items.length, 3);
    assert.deepEqual(blocks[6].content, [web("https://forms.gle/xHhkweXNekTpdpHcA")]);
  });

  it("met en forme l'actualité du pèlerinage (puces « – » et domaines nus)", () => {
    const content = [
      "Sur la plateforme, vous pouvez dès maintenant :",
      "– réserver votre place : pelerinage.ecc.bj/reservation",
      "– réserver un stand : pelerinage.ecc.bj/stands",
      "APPEL AUX DONS",
      "Renseignements : contact-pelerinage@ecc.bj – +229 01 96 71 08 37",
    ].join("\r\n\r\n");

    const blocks = parseRichText(content);
    assert.deepEqual(
      blocks.map((block) => block.type),
      ["paragraph", "list", "heading", "paragraph"],
    );
    assert.deepEqual(blocks[1].items[0], [
      text("réserver votre place : "),
      web("https://pelerinage.ecc.bj/reservation", "pelerinage.ecc.bj/reservation"),
    ]);
  });
});

describe("longueur du texte", () => {
  it("compte le texte visible, listes comprises", () => {
    const blocks = parseRichText("Abc\n\n- de\n- f\n\n**gh** https://i.bj");
    assert.equal(richTextLength(blocks), 3 + 2 + 1 + 2 + 1 + "https://i.bj".length);
  });
});
