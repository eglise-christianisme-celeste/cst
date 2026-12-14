/**
 * Mise en forme légère du contenu saisi au back-office (actualités, sessions).
 *
 * Le texte reste du texte brut : aucune balise HTML n'est interprétée. Ce module
 * le découpe en blocs que les composants React affichent eux-mêmes, sans
 * `dangerouslySetInnerHTML`.
 *
 * Conventions reconnues :
 * - une ligne vide sépare deux paragraphes ; un simple retour à la ligne est conservé ;
 * - « - », « – », « • » ou « * » en début de ligne : liste à puces ;
 * - « 1. » ou « 1) » en début de ligne : liste numérotée (la numérotation saisie est gardée) ;
 * - « ## » en début de ligne : intertitre (« ### » : intertitre secondaire) ;
 *   une ligne seule, entièrement en majuscules, est aussi traitée comme un intertitre ;
 * - « > » en début de ligne : citation ;
 * - **texte** : gras ; *texte* : italique ;
 * - les adresses web (https://…, www.…, ou un domaine comme pelerinage.ecc.bj) et
 *   les adresses e-mail deviennent des liens.
 *
 * Les formulaires du navigateur envoient les retours à la ligne en \r\n : ils sont
 * normalisés avant tout découpage.
 *
 * Ce fichier n'importe rien : il est testé tel quel par `node --test`.
 */

export type InlineNode =
  | { type: "text"; text: string }
  | { type: "strong"; children: InlineNode[] }
  | { type: "em"; children: InlineNode[] }
  | { type: "link"; href: string; text: string; kind: "web" | "email" }
  | { type: "break" };

export type RichBlock =
  | { type: "paragraph"; content: InlineNode[] }
  | { type: "heading"; level: 2 | 3; content: InlineNode[] }
  | { type: "list"; ordered: false; items: InlineNode[][] }
  | { type: "list"; ordered: true; start: number; items: InlineNode[][] }
  | { type: "quote"; content: InlineNode[] };

const HEADING_RE = /^(#{1,3})[ \t]+(.+)$/;
const BULLET_RE = /^[ \t]*[-–—•*][ \t]+(.+)$/;
const ORDERED_RE = /^[ \t]*(\d{1,3})[.)][ \t]+(.+)$/;
const QUOTE_RE = /^[ \t]*>[ \t]?(.*)$/;

const UPPERCASE_HEADING_MAX = 90;

type Pending =
  | { kind: "paragraph"; lines: string[] }
  | { kind: "quote"; lines: string[] }
  | { kind: "item"; ordered: boolean; number: number; lines: string[] };

/** Normalise les fins de ligne (\r\n, \r) en \n. */
export function normalizeLineBreaks(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

/** Une ligne seule, entièrement en majuscules, sans lien : intertitre. */
function isUppercaseHeading(lines: string[]): boolean {
  if (lines.length !== 1) return false;
  const line = lines[0].trim();
  if (line.length < 3 || line.length > UPPERCASE_HEADING_MAX) return false;
  const letters = line.match(/\p{L}/gu) ?? [];
  if (letters.length < 3) return false;
  if (/\p{Ll}/u.test(line)) return false;
  if (/[@/]|:\/\/|www\./i.test(line)) return false;
  return true;
}

function linesToInline(lines: string[]): InlineNode[] {
  const nodes: InlineNode[] = [];
  lines.forEach((line, index) => {
    if (index > 0) nodes.push({ type: "break" });
    nodes.push(...parseInline(line.trim()));
  });
  return nodes;
}

/** Découpe le contenu en blocs affichables. */
export function parseRichText(input: string | null | undefined): RichBlock[] {
  if (!input) return [];

  const blocks: RichBlock[] = [];
  let pending: Pending | null = null;

  const flush = () => {
    if (!pending) return;
    const current = pending;
    pending = null;

    if (current.kind === "paragraph") {
      if (isUppercaseHeading(current.lines)) {
        blocks.push({ type: "heading", level: 2, content: parseInline(current.lines[0].trim()) });
      } else {
        blocks.push({ type: "paragraph", content: linesToInline(current.lines) });
      }
      return;
    }

    if (current.kind === "quote") {
      blocks.push({ type: "quote", content: linesToInline(current.lines) });
      return;
    }

    // Élément de liste : rejoint la liste précédente du même genre, même séparée
    // par des lignes vides. Une liste numérotée qui repart à 1 en ouvre une nouvelle.
    const item = linesToInline(current.lines);
    const last = blocks[blocks.length - 1];
    if (last && last.type === "list" && last.ordered === current.ordered) {
      if (!current.ordered || current.number !== 1) {
        last.items.push(item);
        return;
      }
    }
    if (current.ordered) {
      blocks.push({ type: "list", ordered: true, start: current.number, items: [item] });
    } else {
      blocks.push({ type: "list", ordered: false, items: [item] });
    }
  };

  for (const rawLine of normalizeLineBreaks(input).split("\n")) {
    const line = rawLine.replace(/[ \t]+$/, "");

    if (line.trim() === "") {
      flush();
      continue;
    }

    const heading = HEADING_RE.exec(line);
    if (heading) {
      flush();
      blocks.push({
        type: "heading",
        level: heading[1].length >= 3 ? 3 : 2,
        content: parseInline(heading[2].trim()),
      });
      continue;
    }

    const ordered = ORDERED_RE.exec(line);
    if (ordered) {
      flush();
      pending = { kind: "item", ordered: true, number: Number(ordered[1]), lines: [ordered[2]] };
      continue;
    }

    const bullet = BULLET_RE.exec(line);
    if (bullet) {
      flush();
      pending = { kind: "item", ordered: false, number: 0, lines: [bullet[1]] };
      continue;
    }

    const quote = QUOTE_RE.exec(line);
    if (quote) {
      if (pending && pending.kind !== "quote") flush();
      if (!pending) pending = { kind: "quote", lines: [] };
      if (quote[1].trim() !== "") pending.lines.push(quote[1]);
      continue;
    }

    // Ligne ordinaire : elle prolonge le bloc en cours (paragraphe, élément de
    // liste ou citation), avec un retour à la ligne.
    if (pending) {
      pending.lines.push(line);
    } else {
      pending = { kind: "paragraph", lines: [line] };
    }
  }
  flush();

  return blocks.filter((block) => block.type !== "quote" || block.content.length > 0);
}

// --- Mise en forme dans la ligne : gras, italique, liens --------------------------------

// Domaines nus reconnus (pelerinage.ecc.bj, forms.gle/…) : extensions limitées pour ne pas
// transformer « fichier.pdf » ou « Node.js » en liens.
const BARE_DOMAIN_TLDS = "bj|com|org|net|fr|info|gle|africa";

const INLINE_RE = new RegExp(
  [
    String.raw`(\*\*(?=\S)([^*\n]*?\S)\*\*)`, // 1-2 gras
    String.raw`(\*(?=[^\s*])([^*\n]*?[^\s*])\*)`, // 3-4 italique
    String.raw`([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})`, // 5 e-mail
    String.raw`((?:https?:\/\/|www\.)[^\s<>"«»]+)`, // 6 adresse web
    String.raw`((?:[A-Za-z0-9-]+\.)+(?:${BARE_DOMAIN_TLDS})(?![\p{L}\p{N}-])(?:\/[^\s<>"«»]*)?)`, // 7 domaine nu
  ].join("|"),
  "gu",
);

const TRAILING_PUNCTUATION_RE = /[.,;:!?'’"»]+$/;

// Un domaine nu collé à une lettre, un chiffre, « @ », « . », « / » ou « - » fait partie
// d'un mot plus long : il reste du texte. (Vérifié ici plutôt que par un regard arrière,
// que d'anciens navigateurs ne connaissent pas.)
const DOMAIN_LEFT_BOUNDARY_RE = /[\p{L}\p{N}@./-]/u;

/** Retire la ponctuation finale d'une adresse ; une parenthèse fermante non ouverte aussi. */
function splitTrailing(url: string): [string, string] {
  let core = url;
  let rest = "";
  for (;;) {
    const punctuation = TRAILING_PUNCTUATION_RE.exec(core);
    if (punctuation) {
      rest = punctuation[0] + rest;
      core = core.slice(0, -punctuation[0].length);
      continue;
    }
    if (core.endsWith(")") && (core.match(/\(/g)?.length ?? 0) < (core.match(/\)/g)?.length ?? 0)) {
      rest = ")" + rest;
      core = core.slice(0, -1);
      continue;
    }
    return [core, rest];
  }
}

function pushText(nodes: InlineNode[], text: string) {
  if (!text) return;
  const last = nodes[nodes.length - 1];
  if (last && last.type === "text") {
    last.text += text;
  } else {
    nodes.push({ type: "text", text });
  }
}

/** Gras, italique et liens dans une ligne de texte. */
export function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let cursor = 0;

  for (const match of text.matchAll(INLINE_RE)) {
    const index = match.index ?? 0;
    pushText(nodes, text.slice(cursor, index));
    cursor = index + match[0].length;

    if (match[1] !== undefined) {
      nodes.push({ type: "strong", children: parseInline(match[2]) });
    } else if (match[3] !== undefined) {
      nodes.push({ type: "em", children: parseInline(match[4]) });
    } else if (match[5] !== undefined) {
      nodes.push({ type: "link", kind: "email", href: `mailto:${match[5]}`, text: match[5] });
    } else {
      const raw = match[6] ?? match[7] ?? "";
      const [url, rest] = splitTrailing(raw);
      const glued = match[7] !== undefined && index > 0 && DOMAIN_LEFT_BOUNDARY_RE.test(text[index - 1]);
      if (glued || url.length < 4 || /^(https?:\/\/|www\.)$/i.test(url)) {
        pushText(nodes, raw);
      } else {
        const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
        nodes.push({ type: "link", kind: "web", href, text: url });
        pushText(nodes, rest);
      }
    }
  }
  pushText(nodes, text.slice(cursor));
  return nodes;
}

/** Longueur du texte visible, pour décider de la mise en colonnes. */
export function richTextLength(blocks: RichBlock[]): number {
  const inlineLength = (nodes: InlineNode[]): number =>
    nodes.reduce((total, node) => {
      if (node.type === "text" || node.type === "link") return total + node.text.length;
      if (node.type === "strong" || node.type === "em") return total + inlineLength(node.children);
      return total + 1;
    }, 0);

  return blocks.reduce((total, block) => {
    if (block.type === "list") {
      return total + block.items.reduce((sum, item) => sum + inlineLength(item), 0);
    }
    return total + inlineLength(block.content);
  }, 0);
}
