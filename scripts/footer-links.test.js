// Behaviour tests for the italic footer links and gold hover treatment (issue #196).
// Pure file-content checks, same pattern as the footer-spacing tests — plus one
// cascade check: the project's hover rule must outrank the kit's motion.css rule
// (globals.css loads first; the kit's .footer ul a:hover wins at equal specificity,
// which is exactly what made the gold hover invisible).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const kitCss = readFileSync(new URL("../public/assets/motion/motion.css", import.meta.url), "utf8");
const component = readFileSync(new URL("../components/site-footer.tsx", import.meta.url), "utf8");

// Minimal specificity calculator for the selector shapes used in this repo:
// type selectors, .classes, [attributes], :pseudo-classes, :not(attribute),
// and combinators. Returns [classLevel, elementLevel].
function specificity(selector) {
  const s = selector.replace(/:not\(\s*([^)]+?)\s*\)/g, " $1 ").replace(/>/g, " ");
  const re = /(:[\w-]+)|(\[[^\]]+\])|(\.[\w-]+)|(#[\w-]+)|([a-z][\w-]*)/gi;
  let classes = 0;
  let elements = 0;
  let m;
  while ((m = re.exec(s)) !== null) {
    if (m[1]) classes += 1;                  // :hover and other pseudo-classes
    else if (m[2]) classes += 1;             // attribute selector
    else if (m[3]) classes += 1;             // .class
    else if (m[4]) classes += 10;            // #id
    else if (m[5]) elements += 1;            // element selector
  }
  return [classes, elements];
}

test("footer column links render in italic", () => {
  assert.match(
    css,
    /body > footer\.closing \.footer__col a[^{]*\{[^}]*font-style:\s*italic/s,
    "footer column links must carry font-style: italic",
  );
});

test("legal-row links render in italic", () => {
  assert.match(
    css,
    /body > footer\.closing \.footer__legal a[^{]*\{[^}]*font-style:\s*italic/s,
    "the legal row's links (credits, legal, admin, socials) must carry font-style: italic",
  );
});

test("the brand logo/tagline row is not italicised and keeps its treatment", () => {
  assert.doesNotMatch(
    css,
    /\.nav__logo[^{]*\{[^}]*font-style/s,
    "the brand logo must not carry font-style",
  );
  assert.doesNotMatch(
    css,
    /\.footer__lede[^{]*\{[^}]*font-style/s,
    "the brand tagline must not carry font-style",
  );
  assert.match(component, /className="nav__logo"/, "the brand logo must still render");
  assert.match(component, /className="footer__lede"/, "the brand tagline must still render");
});

test("the gold hover treatment on the footer links is kept", () => {
  assert.match(
    css,
    /body > footer\.closing \.footer__col ul a:hover\s*\{[^}]*color:\s*var\(--p-inv-accent\)/s,
    "column links must keep turning gold on hover",
  );
  assert.match(
    css,
    /body > footer\.closing \.footer__legal a:hover\s*\{[^}]*color:\s*var\(--p-inv-accent\)/s,
    "legal-row links must keep turning gold on hover",
  );
  assert.match(
    css,
    /body > footer\.closing \.socials a:hover\s*\{[^}]*color:\s*var\(--p-inv-accent\)/s,
    "socials must keep turning gold on hover",
  );
});

test("the column-link hover rule outranks the kit's motion.css hover rule", () => {
  const projectRuleMatch = css.match(
    /(body > footer\.closing \.footer__col ul a:hover)\s*\{[^}]*color:\s*var\(--p-inv-accent\)[^}]*\}/s,
  );
  assert.ok(projectRuleMatch, "the project must carry a .footer__col ul a:hover rule");
  const kitMatch = kitCss.match(/(html:not\(\[data-motion="off"\]\) \.footer ul a:hover)\s*\{[^}]*\}/);
  assert.ok(kitMatch, "the kit's motion.css must still carry .footer ul a:hover (the rule this fix fights)");
  const [projectClasses, projectElements] = specificity(projectRuleMatch[1]);
  const [kitClasses, kitElements] = specificity(kitMatch[1]);
  assert.ok(
    projectClasses > kitClasses || (projectClasses === kitClasses && projectElements > kitElements),
    `project rule (${projectClasses} classes / ${projectElements} elements) must strictly beat the kit's motion rule (${kitClasses}/${kitElements}) — globals.css loads first`,
  );
});
