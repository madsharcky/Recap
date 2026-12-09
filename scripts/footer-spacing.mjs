// Pure footer/closing-call spacing logic (issue #132).
//
// The footer and the statement section hug their content: columns, h3 margins,
// the legal row and the statement height are all kit spacing variables
// (--s-1 … --s-10), never px/rem literals. app/globals.css renders exactly this
// table; scripts/footer-spacing.test.js verifies the table, the generated CSS
// and that the shipped globals.css carries the same values — no drift.

export const KIT_SPACING_VARS = [
  "--s-1", "--s-2", "--s-3", "--s-4", "--s-5",
  "--s-6", "--s-7", "--s-8", "--s-9", "--s-10",
];

// The compact footer's spacing tokens. Every value here must be a kit spacing
// variable; the kit's own defaults are deliberately not repeated here.
export const FOOTER_SPACING = {
  paddingBlock: "--s-5",      // chrome around the footer (top + bottom)
  gridRowGap: "--s-4",        // row gap of the link columns grid
  columnTitleMargin: "--s-2",  // margin under each column h3
  columnLinkGap: "--s-2",     // gap between a column's links
  linksGap: "--s-5",          // gap between the columns and the legal row
  legalGap: "--s-3",          // legal row row gap
  legalColumnGap: "--s-4",    // legal row column gap
  legalPaddingTop: "--s-4",   // legal row top padding (the rule sits above it)
};

// The statement section hugs its content instead of taking a full screen.
// height/min-height are not spacing values, so literals are allowed there.
export const STATEMENT_SPEC = {
  height: "auto",
  minHeight: "0",
  paddingTop: "--s-8",
  paddingBottom: "--s-6",
};

export function validateFooterSpacing() {
  const problems = [];
  for (const [key, token] of Object.entries(FOOTER_SPACING)) {
    if (!KIT_SPACING_VARS.includes(token)) {
      problems.push(`FOOTER_SPACING.${key}: "${token}" is not a kit spacing variable (${KIT_SPACING_VARS.join(", ")})`);
    }
  }
  for (const [key, token] of Object.entries({ paddingTop: STATEMENT_SPEC.paddingTop, paddingBottom: STATEMENT_SPEC.paddingBottom })) {
    if (!KIT_SPACING_VARS.includes(token)) {
      problems.push(`STATEMENT_SPEC.${key}: "${token}" is not a kit spacing variable`);
    }
  }
  if (STATEMENT_SPEC.height !== "auto") problems.push(`STATEMENT_SPEC.height: "${STATEMENT_SPEC.height}" — the statement must hug its content (height: auto)`);
  if (STATEMENT_SPEC.minHeight !== "0") problems.push(`STATEMENT_SPEC.minHeight: "${STATEMENT_SPEC.minHeight}" — the dead band must go (min-height: 0)`);
  return problems;
}

// The exact CSS app/globals.css carries. Generated here so the table and the
// shipped rules cannot drift apart. The selector prefix (body > footer.closing)
// carries the specificity to beat the kit's unlayered rules — globals.css is
// linked before the kit stylesheets, so specificity is the only lever. (The
// footer is a sibling of <main>, not a child of it.)
export function footerCss(tokens = FOOTER_SPACING) {
  return [
    `body > footer.closing { height: auto; min-height: 0; padding-block: var(${tokens.paddingBlock}); }`,
    `body > footer.closing > .wrap { display: block; height: auto; }`,
    `body > footer.closing .grid { row-gap: var(${tokens.gridRowGap}); }`,
    `body > footer.closing .footer__col h3 { margin-bottom: var(${tokens.columnTitleMargin}); }`,
    `body > footer.closing .footer__col ul { gap: var(${tokens.columnLinkGap}); }`,
    `body > footer.closing .closing__links { gap: var(${tokens.linksGap}); }`,
    `body > footer.closing .footer__legal { gap: var(${tokens.legalGap}) var(${tokens.legalColumnGap}); padding-top: var(${tokens.legalPaddingTop}); }`,
  ].join("\n");
}

export function statementCss(spec = STATEMENT_SPEC) {
  return `main > section.section.statement { height: ${spec.height}; min-height: ${spec.minHeight}; padding-block: var(${spec.paddingTop}) var(${spec.paddingBottom}); }`;
}

// The full override block for app/globals.css.
export function overrideCss() {
  return `${footerCss()}\n${statementCss()}`;
}
