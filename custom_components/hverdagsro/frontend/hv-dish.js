/* Hverdagsro – the dishes on a plate, as Middagsro draws them (the same drawings, so the meal looks the same in both
   apps). Used by the kitchen screen's Fuld look (hv-kokken-fuld.js). dishKind() guesses the kind of dish from its
   name; dishArt() draws it on a plate (a dashed plate when nothing is planned or the family eats out). */
export const dishKind = (n) => {
  n = String(n || "").toLowerCase();
  if (!n) return "tom";
  if (/spiser ude|takeaway|take-away|ude$/.test(n)) return "ude";
  if (/rugbrød/.test(n)) return "rugbrod";
  if (/rester|fryser/.test(n) && !/laks|chili|frikadel|pølse|pita|risotto/.test(n)) return "rester";
  if (/laks|fisk|torsk|rødspætte|sej|tun/.test(n)) return "laks";
  if (/chili|gryde|bolognese|kødsovs/.test(n)) return "chili";
  if (/frikadel|krebinet|karbonade|bøf|burger/.test(n)) return "frikadeller";
  if (/cæsar|salat/.test(n)) return "salat";
  if (/pita|tortilla|baguette|kebab|taco|wrap|burrito/.test(n)) return "pita";
  if (/risotto|ris |stegte ris|ris$|karry/.test(n)) return "ris";
  if (/pølse/.test(n)) return "polse";
  if (/lasagne|spaghetti|pasta|nudel|pizza/.test(n)) return "pasta";
  if (/suppe/.test(n)) return "suppe";
  if (/kylling|mørbrad|oksekød|wok|svin|flæsk|kotelet/.test(n)) return "kylling";
  if (/kage|omelet|æggekage|tærte|pandekage/.test(n)) return "aeg";
  return "andet";
};
const DISH = {
  laks: `<path d="M30 46 q14 -16 40 -6 q6 10 0 18 q-26 10 -40 -4Z" fill="#F08A5D"/><path d="M40 42 l4 14 M50 40 l4 16 M60 40 l3 16" stroke="#FBD1B8" stroke-width="2.4" stroke-linecap="round"/><g fill="#2E9E5B"><circle cx="34" cy="68" r="6"/><circle cx="42" cy="72" r="6"/><circle cx="38" cy="64" r="5"/></g><path d="M56 66 q10 -4 16 4 q-8 8 -16 4Z" fill="#7DBE5A"/><path d="M58 70 q6 -2 10 2" stroke="#4E8C35" stroke-width="1.4" fill="none"/><circle cx="68" cy="34" r="6" fill="#F7E36B" stroke="#D9C24A" stroke-width="1.4"/>`,
  chili: `<circle cx="50" cy="50" r="22" fill="#B5371F"/><g fill="#5A1F12"><ellipse cx="42" cy="44" rx="4" ry="2.6"/><ellipse cx="56" cy="52" rx="4" ry="2.6"/><ellipse cx="47" cy="58" rx="4" ry="2.6"/><ellipse cx="58" cy="41" rx="4" ry="2.6"/></g><g fill="#F3B34C"><circle cx="50" cy="46" r="2"/><circle cx="40" cy="54" r="2"/><circle cx="60" cy="58" r="2"/></g><path d="M38 40 q10 -6 22 2" stroke="#fff" stroke-width="2.4" fill="none" opacity=".75" stroke-linecap="round"/>`,
  frikadeller: `<g fill="#8A4B2A"><ellipse cx="38" cy="44" rx="10" ry="8"/><ellipse cx="56" cy="40" rx="10" ry="8"/><ellipse cx="48" cy="56" rx="10" ry="8"/></g><g fill="#B26A3E" opacity=".6"><ellipse cx="36" cy="41" rx="4" ry="2"/><ellipse cx="54" cy="37" rx="4" ry="2"/><ellipse cx="46" cy="53" rx="4" ry="2"/></g><g fill="#F2C66D" stroke="#D9A441" stroke-width="1.4"><path d="M62 54 l10 2 l-4 9 l-9 -3Z"/><path d="M66 46 l9 -1 l1 9 l-9 1Z"/></g><g fill="#2E9E5B"><circle cx="32" cy="64" r="4"/><circle cx="38" cy="68" r="4"/></g>`,
  salat: `<g fill="#6DBA4F"><path d="M30 50 q8 -22 20 -20 q-2 14 -20 20Z"/><path d="M50 30 q20 0 22 18 q-14 -2 -22 -18Z"/><path d="M70 52 q-2 20 -20 22 q2 -14 20 -22Z"/><path d="M48 72 q-20 0 -20 -16 q14 2 20 16Z"/></g><g fill="#F3DFA6" stroke="#D9B865" stroke-width="1.2"><rect x="40" y="44" width="7" height="7" rx="1.5"/><rect x="54" y="52" width="7" height="7" rx="1.5"/><rect x="46" y="58" width="6" height="6" rx="1.5"/></g><g fill="#E7B172"><path d="M52 40 q8 -2 10 4 q-6 4 -10 -4Z"/></g>`,
  pita: `<path d="M26 58 q4 -26 30 -26 q24 2 22 20 q-4 18 -26 20 q-24 2 -26 -14Z" fill="#E9C389"/><path d="M34 54 q20 -10 40 -4" stroke="#C99A5C" stroke-width="2" fill="none"/><g fill="#6DBA4F"><circle cx="44" cy="44" r="5"/><circle cx="56" cy="42" r="4"/></g><g fill="#E5483C"><circle cx="50" cy="48" r="3.4"/><circle cx="62" cy="46" r="3"/></g><path d="M38 50 q12 -6 26 -2" stroke="#F4E9D8" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  ris: `<circle cx="50" cy="50" r="22" fill="#F3EEDD"/><g fill="#E4DCC2">${Array.from({ length: 14 }, (_, i) => `<ellipse cx="${36 + ((i * 7) % 28)}" cy="${38 + ((i * 11) % 26)}" rx="2.6" ry="1.2" transform="rotate(${i * 25} ${36 + ((i * 7) % 28)} ${38 + ((i * 11) % 26)})"/>`).join("")}</g><g fill="#2E9E5B"><circle cx="58" cy="44" r="4"/><circle cx="44" cy="58" r="3.4"/></g><path d="M64 64 q8 -10 14 -2 q-6 8 -14 2Z" fill="#E7B172"/>`,
  polse: `<g stroke-linecap="round"><path d="M30 42 q20 -8 40 0" stroke="#A7472A" stroke-width="9"/><path d="M30 56 q20 -8 40 0" stroke="#B85433" stroke-width="9"/></g><path d="M34 41 q16 -6 32 0 M34 55 q16 -6 32 0" stroke="#E08D6A" stroke-width="2" fill="none"/><g fill="#F2C66D"><circle cx="40" cy="68" r="4"/><circle cx="50" cy="70" r="4"/><circle cx="60" cy="68" r="4"/></g>`,
  pasta: `<g fill="none" stroke="#F2D27A" stroke-width="3" stroke-linecap="round"><path d="M32 50 q8 -14 18 0 q10 14 18 0"/><path d="M30 58 q10 -12 20 0 q10 12 20 0"/><path d="M34 42 q8 -10 16 0 q8 10 16 0"/></g><circle cx="50" cy="50" r="10" fill="#C2412B" opacity=".9"/><g fill="#7DBE5A"><circle cx="46" cy="47" r="2"/><circle cx="54" cy="52" r="2"/></g>`,
  suppe: `<circle cx="50" cy="50" r="24" fill="#E8B04B"/><circle cx="50" cy="50" r="24" fill="none" stroke="#fff" stroke-width="3" opacity=".6"/><g fill="#7DBE5A"><circle cx="42" cy="46" r="3"/><circle cx="58" cy="54" r="3"/></g><g fill="#B5371F"><rect x="52" y="40" width="6" height="5" rx="1"/><rect x="40" y="56" width="6" height="5" rx="1"/></g>`,
  kylling: `<path d="M30 52 q2 -16 22 -16 q18 2 18 14 q0 14 -20 16 q-20 0 -20 -14Z" fill="#E7B172"/><path d="M36 48 q12 -6 28 0 M38 56 q12 -5 24 0" stroke="#C98C4E" stroke-width="2.4" fill="none"/><g fill="#2E9E5B"><circle cx="66" cy="66" r="5"/><circle cx="72" cy="60" r="4"/></g><g fill="#F2C66D"><circle cx="34" cy="68" r="4"/><circle cx="42" cy="72" r="4"/></g>`,
  aeg: `<circle cx="50" cy="50" r="22" fill="#F7D774"/><g fill="#F2C66D" stroke="#D9A441" stroke-width="1"><path d="M38 44 l8 -2 l1 7 l-8 1Z"/><path d="M54 56 l8 -1 l0 7 l-8 0Z"/></g><g fill="#2E9E5B"><circle cx="58" cy="44" r="3"/><circle cx="44" cy="58" r="3"/></g><g fill="#B85433"><rect x="48" y="46" width="6" height="4" rx="1"/></g>`,
  rester: `<rect x="28" y="34" width="44" height="34" rx="7" fill="#DCE7F2" stroke="#9FB3C8" stroke-width="2"/><rect x="26" y="30" width="48" height="9" rx="4" fill="#7FA6CF"/><path d="M36 52 q14 -8 28 0" stroke="#B5371F" stroke-width="7" stroke-linecap="round" opacity=".7"/><circle cx="66" cy="62" r="7" fill="#fff" stroke="#9FB3C8" stroke-width="1.5"/><path d="M66 58 v4 l3 2" stroke="#7FA6CF" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
  rugbrod: `<rect x="30" y="34" width="40" height="30" rx="5" fill="#6B4A36"/><g fill="#8A6A52"><circle cx="38" cy="42" r="1.6"/><circle cx="50" cy="40" r="1.6"/><circle cx="62" cy="44" r="1.6"/><circle cx="44" cy="54" r="1.6"/><circle cx="58" cy="56" r="1.6"/></g><path d="M32 36 q18 -8 36 0" stroke="#E9C389" stroke-width="4" fill="none" stroke-linecap="round"/><g fill="#6DBA4F"><circle cx="40" cy="36" r="4"/></g><g fill="#F08A5D"><ellipse cx="56" cy="36" rx="6" ry="3"/></g>`,
  ude: `<path d="M38 30 v16 q0 6 6 6 v20" stroke="#8A93A6" stroke-width="3.4" fill="none" stroke-linecap="round"/><path d="M34 30 v10 M42 30 v10" stroke="#8A93A6" stroke-width="3" stroke-linecap="round"/><path d="M62 30 q-8 8 -2 22 v20" stroke="#8A93A6" stroke-width="3.4" fill="none" stroke-linecap="round"/><circle cx="50" cy="50" r="8" fill="none" stroke="#C5CBD6" stroke-width="2" stroke-dasharray="3 3"/>`,
  tom: `<circle cx="50" cy="50" r="10" fill="none" stroke="#C5CBD6" stroke-width="2" stroke-dasharray="3 3"/>`,
  andet: `<g fill="#2E9E5B"><circle cx="40" cy="44" r="7"/><circle cx="46" cy="38" r="6"/></g><path d="M50 52 q12 -10 22 0 q-10 12 -22 0Z" fill="#E7B172"/><g fill="#F2C66D"><circle cx="40" cy="62" r="5"/><circle cx="50" cy="66" r="5"/></g>`,
};
export const dishArt = (name, cls = "kf-dish") => {
  const k = dishKind(name);
  const plate = k === "ude" || k === "tom"
    ? `<circle cx="50" cy="50" r="40" fill="rgba(255,255,255,.05)" stroke="rgba(255,255,255,.25)" stroke-width="2" stroke-dasharray="4 5"/>`
    : k === "rester"
      ? `<circle cx="50" cy="50" r="40" fill="rgba(255,255,255,.08)"/>`
      : `<circle cx="50" cy="52" r="42" fill="#000" opacity=".08"/><circle cx="50" cy="50" r="42" fill="#FFFFFF"/><circle cx="50" cy="50" r="34" fill="#F6F4EF" stroke="#E9E5DC" stroke-width="1.5"/>`;
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true">${plate}${DISH[k]}</svg>`;
};
