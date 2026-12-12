/* Hverdagsro – Husbyggeren's library in 3D (0.39): what the family can put in a room, by category, with sizes and
   where it goes. Prototype: "Hverdagsro – runde 7" (Bibliotek, Nyt i biblioteket). The pictures are one sprite,
   hv-m3-lib.webp, made from these pieces (tests/frontend/tools/thumbs.mjs), CELL_W × CELL_H a picture, COLS a row.

     CAT: [{ c: category, items: [{ n, k: "fk" | "lk", v: kind, s: [w, d, h] metres, pl: placement, opts?: placements,
            y?: height above the floor (on a wall: its foot), x?: more of the piece (fill, kind …),
            vars?: [{ l: label, s: [w, d, h], x? }] }] }]
     placement: "Gulv" | "Væg" | "Loft" | "På møbel" */
export const CELL_W = 120, CELL_H = 100, COLS = 10;

const it = (n, k, v, s, pl = "Gulv", more = {}) => ({ n, k, v, s, pl, ...more });
const f = (n, v, s, pl, more) => it(n, "fk", v, s, pl, more);
const l = (n, v, s, pl, more) => it(n, "lk", v, s, pl, more);

export const CAT = [
  { c: "Møbler", items: [
    f("Sofa", "sofa", [2.2, 0.9, 0.82]), f("Sovesofa med chaiselong", "sofabed", [2.1, 0.9, 0.82], "Gulv", { x: { side: -1 } }),
    f("Lænestol", "arm", [0.8, 0.8, 1.0]), f("Lænestol med træstel", "lounge", [0.72, 0.8, 1.0]), f("Spisebord", "table", [1.8, 0.9, 0.75]),
    f("Stol", "chair", [0.45, 0.5, 0.84]), f("Sofabord", "coffee", [1.0, 0.6, 0.42]), f("Sofabord, marmor", "coffeem", [1.2, 0.7, 0.42]),
    f("Rullebord", "trolley", [0.55, 0.55, 0.6]), f("Sidebord", "sidet", [0.5, 0.5, 0.52]), f("Dobbeltseng", "bed2", [1.6, 2.0, 0.6]),
    f("Seng med høj gavl", "bedh", [1.8, 2.1, 1.25]), f("Natbord", "nightstand", [0.45, 0.35, 0.55]), f("Natbord på væggen", "nsw", [0.4, 0.3, 0.25], "Væg", { y: 0.45 }),
    f("Kommode", "dresser", [1.0, 0.45, 0.8]), f("Skrivebord", "desk", [1.4, 0.7, 0.75]), f("Kontorstol", "ochair", [0.6, 0.6, 1.0]),
    f("Reol", "shelf", [0.8, 0.35, 1.8]), f("Vægreol med skab", "wallunit", [1.5, 0.3, 2.0], "Væg", { y: 0 }), f("Kassereol", "montana", [0.7, 0.35, 0.76]),
    f("Vitrineskab", "vitrine", [1.2, 0.42, 1.85]), f("Bænk", "bench", [1.2, 0.36, 0.45]), f("Puf", "pouf", [0.6, 0.6, 0.42]),
    f("Sækkestol", "beanbag", [0.7, 0.7, 0.6]), f("Tæppe", "rug", [2.0, 1.4, 0.01]), f("Hynde", "pad", [1.2, 0.6, 0.12]),
  ] },
  { c: "Lamper", items: [
    l("Pendel", "pendant", [0.45, 0.45, 0.3], "Loft"), l("Pendel, tromle", "drum", [0.42, 0.42, 0.6], "Loft"),
    l("Lang pendel, op og ned", "ensis", [1.2, 0.06, 0.75], "Loft"), l("Loftlampe", "ceiling", [0.4, 0.4, 0.1], "Loft"),
    l("Loftlampe med ringe", "ripls", [0.5, 0.5, 0.1], "Loft"), l("Spot", "spot", [0.12, 0.12, 0.05], "Loft"),
    l("Gulvlampe", "floor", [0.45, 0.45, 1.5]), l("Gulvlampe, stor skærm", "ph80", [0.6, 0.6, 1.4]), l("Bordlampe", "table", [0.3, 0.3, 0.45], "På møbel", { opts: ["Gulv", "På møbel"] }),
    l("Svampelampe", "panthella", [0.3, 0.3, 0.34], "På møbel", { opts: ["Gulv", "På møbel"], vars: [{ l: "Lille", s: [0.25, 0.25, 0.34] }, { l: "Mellem", s: [0.32, 0.32, 0.43] }, { l: "Gulv", s: [0.5, 0.5, 1.3] }] }),
    l("Væglampe", "wall", [0.25, 0.2, 0.3], "Væg", { y: 1.6 }), l("Spejl med lys", "mirrorl", [0.9, 0.04, 0.9], "Væg", { y: 1.0, vars: [{ l: "Ø 60", s: [0.6, 0.04, 0.6] }, { l: "Ø 90", s: [0.9, 0.04, 0.9] }, { l: "Ø 110", s: [1.1, 0.04, 1.1] }] }),
    l("Skylampe", "cloud", [0.7, 0.4, 0.4], "Loft"), l("Luftballon", "balloon", [0.42, 0.42, 0.75], "Loft"), l("LED-bånd", "strip", [1.0, 0.02, 0.02], "På møbel", { y: 0.7 }),
  ] },
  { c: "Planter", items: [
    f("Monstera", "monstera", [0.7, 0.7, 1.1]), f("Fiolinfigen", "ficus", [0.9, 0.9, 1.8]), f("Oliventræ", "olive", [0.8, 0.8, 1.6]),
    f("Palme", "palm", [0.9, 0.9, 1.7]), f("Lille plante", "plants", [0.3, 0.3, 0.3], "På møbel", { opts: ["Gulv", "På møbel"] }),
    f("Kaktus", "cactus", [0.3, 0.3, 0.55], "På møbel", { opts: ["Gulv", "På møbel"] }), f("Hængeplante", "hang", [0.4, 0.4, 0.5], "Loft", { y: 1.9 }),
  ] },
  { c: "Billeder", items: [
    f("Plakat", "pic", [0.5, 0.03, 0.7], "Væg", { y: 1.15, vars: [{ l: "30 × 40", s: [0.3, 0.03, 0.4] }, { l: "50 × 70", s: [0.5, 0.03, 0.7] }, { l: "70 × 100", s: [0.7, 0.03, 1.0] }, { l: "100 × 70", s: [1.0, 0.03, 0.7] }] }),
    f("Lærred", "canvas", [1.0, 0.04, 0.7], "Væg", { y: 1.15 }),
    f("Spejl", "mirror", [0.6, 0.04, 0.6], "Væg", { y: 1.1, vars: [{ l: "Rundt", s: [0.6, 0.04, 0.6], x: { round: true } }, { l: "Højt", s: [0.5, 0.04, 1.6], x: {} }], x: { round: true } }),
  ] },
  { c: "TV", items: [
    f("TV på væg", "tvw", [1.23, 0.06, 0.71], "Væg", { y: 1.0, vars: [{ l: '43"', s: [0.97, 0.06, 0.56] }, { l: '55"', s: [1.23, 0.06, 0.71] }, { l: '65"', s: [1.45, 0.06, 0.83] }, { l: '77"', s: [1.72, 0.06, 0.99] }, { l: '85"', s: [1.9, 0.06, 1.09] }] }),
    f("TV på fod", "tvf", [1.23, 0.3, 0.8], "På møbel", { opts: ["Gulv", "På møbel"] }),
  ] },
  { c: "Højttalere", items: [
    f("Lille højttaler", "spk", [0.12, 0.12, 0.18], "På møbel", { opts: ["Gulv", "Væg", "På møbel"] }), f("Stor højttaler", "spkl", [0.24, 0.2, 0.3], "På møbel", { opts: ["Gulv", "Væg", "På møbel"] }),
    f("Soundbar", "bar", [0.9, 0.1, 0.07], "På møbel"), f("Subwoofer", "sub", [0.35, 0.35, 0.38]), f("Gulvhøjttaler", "spkf", [0.25, 0.3, 1.0]),
    f("Loftshøjttaler", "spkc", [0.22, 0.22, 0.02], "Loft"), f("Væghøjttaler", "spkw", [0.16, 0.12, 0.26], "Væg", { y: 1.8 }), f("Højttaler i hjørnet", "sonos", [0.13, 0.26, 0.16], "Væg", { y: 1.95 }),
  ] },
  { c: "Hvidevarer", items: [
    f("Køleskab", "fridge", [0.6, 0.65, 1.85]), f("Kølefryseskab", "frfr", [0.6, 0.65, 1.85]), f("Fryser", "freezer", [0.6, 0.65, 1.55]),
    f("Ovn", "oven", [0.6, 0.56, 0.6], "Gulv", { y: 0.85 }), f("Mikroovn", "micro", [0.5, 0.4, 0.4], "På møbel"), f("Opvaskemaskine", "dish", [0.6, 0.6, 0.88]),
    f("Vaskemaskine", "washer", [0.6, 0.6, 0.85]), f("Tørretumbler", "dryer", [0.6, 0.6, 0.85]), f("Vinkøleskab", "winec", [0.6, 0.5, 0.88]),
    f("Kogeplade", "hob", [0.6, 0.52, 0.01], "På møbel", { y: 0.91 }), f("Emhætte", "hood", [0.6, 0.5, 0.6], "Væg", { y: 1.5 }), f("Emhætte i loftet", "hoodc", [0.9, 0.5, 0.04], "Loft"),
    f("Airfryer", "airfryer", [0.3, 0.38, 0.33], "På møbel"), f("Lille køleskab", "fridge", [0.55, 0.57, 0.84]),
  ] },
  { c: "Skabe", items: [
    f("Åbent modul", "modo", [0.8, 0.6, 2.0], "Gulv", { x: { fill: "shelf" }, vars: [{ l: "Hylder", s: [0.8, 0.6, 2.0], x: { fill: "shelf" } }, { l: "Bøjler", s: [0.8, 0.6, 2.0], x: { fill: "hang" } }, { l: "Sko", s: [0.8, 0.6, 2.0], x: { fill: "shoes" } }] }),
    f("Modul med låger", "modc", [0.6, 0.6, 2.0]), f("Skuffemodul", "modd", [0.6, 0.6, 0.8]), f("Højskab", "tallc", [0.6, 0.6, 2.2]),
    f("Overskab", "wallc", [0.6, 0.35, 0.7], "Væg", { y: 1.45 }), f("Skab med fyldninger", "wardp", [1.0, 0.6, 2.3]),
    f("Hjørneskab", "wardl", [1.25, 0.6, 2.3], "Gulv", { x: { ret: 0.6, side: 1 } }), f("Garderobe med bænk", "locker", [1.6, 0.35, 1.9]),
    f("Hylder på skinner", "pshelf", [1.0, 0.3, 1.1], "Væg", { y: 1.0, x: { fill: "pantry" }, vars: [{ l: "Med ting", s: [1.0, 0.3, 1.1], x: { fill: "pantry" } }, { l: "Tomme", s: [1.0, 0.3, 1.1], x: { fill: "" } }] }),
    f("Bordplade på væg", "wtop", [1.2, 0.6, 0.9], "Gulv"),
    f("Knagerække", "hooks", [1.0, 0.04, 0.03], "Væg", { y: 1.7, x: { coats: 4 } }), f("Tørrestativ på væg", "dryw", [1.0, 0.45, 0.03], "Væg", { y: 1.0 }),
  ] },
  { c: "Køkken", items: [
    f("Underskab", "kbase", [0.6, 0.6, 0.88]), f("Vaskeskab", "ksink", [0.8, 0.6, 0.88]), f("Køkkenø", "kisland", [2.4, 1.0, 0.88]),
    f("Køkkenø med vask", "kisland", [2.4, 1.0, 0.88], "Gulv", { x: { sink: 0.4 } }), f("Låge til et rum", "kdoor", [0.62, 0.04, 2.3]),
    f("Ting på køkkenbordet", "kdeco", [1.2, 0.55, 0.35], "På møbel", { y: 0.91 }),
  ] },
  { c: "Bad", items: [
    f("Vaskeskab, væghængt", "vanityw", [1.2, 0.5, 0.5], "Væg", { y: 0 }), f("Armatur til badekar", "tubtap", [0.3, 0.3, 0.1], "Væg", { y: 0.95 }),
    f("Flasker og sæbe", "soap", [0.4, 0.08, 0.2], "På møbel"), f("Niche i væggen", "niche", [0.55, 0.05, 0.3], "Væg", { y: 1.1 }),
  ] },
  { c: "Børn", items: [
    f("Tremmeseng", "cot", [0.7, 1.25, 0.9], "Gulv", { x: { canopy: true } }), f("Juniorseng", "jbed", [0.8, 1.65, 0.6]), f("Legetøjsreol", "toyshelf", [1.2, 0.4, 0.6]),
    f("Legetøj · biler", "toys", [1.4, 0.9, 0.5], "Gulv", { x: { kind: "cars" } }), f("Legetøj · baby", "toys", [1.2, 0.8, 0.3], "Gulv", { x: { kind: "baby" } }),
    f("Legetøj · bamser", "toys", [0.9, 0.6, 0.5], "Gulv", { x: { kind: "plush" } }), f("Vejtæppe", "rugroad", [2.0, 1.4, 0.01]),
  ] },
  { c: "Garage", items: [
    f("Projektor", "proj", [0.32, 0.26, 0.36], "Loft"), f("Lærred", "screen", [2.0, 0.1, 1.25], "Væg", { y: 2.15 }), f("Vægtstativ med bænk", "gym", [1.1, 1.3, 1.2]),
    f("Gåbånd", "pad2", [0.6, 1.3, 0.1]), f("Træningsbold", "exball", [0.6, 0.6, 0.6]),
  ] },
  { c: "Pynt", items: [
    f("Pynt", "deco", [0.8, 0.25, 0.3], "På møbel", { opts: ["Gulv", "Væg", "På møbel"] }), f("Midt på bordet", "tdeco", [0.8, 0.3, 0.3], "På møbel"),
    f("Skærm", "pc", [0.55, 0.25, 0.45], "På møbel"),
  ] },
];
// each item's picture in the sprite, in the order above
let n = 0;
for (const c of CAT) for (const x of c.items) x.th = n++;
export const COUNT = n;
/* where a placement puts a piece's foot (metres above the floor); the room's height for the ceiling */
export function footOf(item, pl, roomH = 2.5) {
  if (pl === "Loft") return roomH;
  if (pl === "På møbel") return item.y != null && item.pl === "På møbel" ? item.y : 0.75;
  if (pl === "Væg") return item.y != null ? item.y : 1.2;
  return item.y != null && item.pl === "Gulv" ? item.y : 0;
}
// the categories and names in English
export const EN = {
  Airfryer: "Air fryer", "Lille køleskab": "Small fridge", "Hylder på skinner": "Shelves on rails", "Bordplade på væg": "Worktop on the wall", "Med ting": "With things", Tomme: "Empty",
  Møbler: "Furniture", Lamper: "Lamps", Planter: "Plants", Billeder: "Pictures", TV: "TV", Højttalere: "Speakers", Hvidevarer: "Appliances", Skabe: "Cabinets", Køkken: "Kitchen", Bad: "Bathroom", Børn: "Children", Garage: "Garage", Pynt: "Decoration",
  Sofa: "Sofa", "Sovesofa med chaiselong": "Sofa bed with chaise", Lænestol: "Armchair", "Lænestol med træstel": "Armchair with wooden frame", Spisebord: "Dining table", Stol: "Chair", Sofabord: "Coffee table", "Sofabord, marmor": "Coffee table, marble",
  Rullebord: "Trolley", Sidebord: "Side table", Dobbeltseng: "Double bed", "Seng med høj gavl": "Bed with tall headboard", Natbord: "Bedside table", "Natbord på væggen": "Floating bedside table", Kommode: "Chest of drawers", Skrivebord: "Desk", Kontorstol: "Office chair",
  Reol: "Bookcase", "Vægreol med skab": "Wall unit with cabinet", Kassereol: "Box shelf", Vitrineskab: "Glass cabinet", Bænk: "Bench", Puf: "Pouf", Sækkestol: "Bean bag", Tæppe: "Rug", Hynde: "Cushion",
  Pendel: "Pendant", "Pendel, tromle": "Drum pendant", "Lang pendel, op og ned": "Long pendant, up and down", Loftlampe: "Ceiling lamp", "Loftlampe med ringe": "Ceiling lamp with rings", Spot: "Spot", Gulvlampe: "Floor lamp", "Gulvlampe, stor skærm": "Floor lamp, large shade",
  Bordlampe: "Table lamp", Svampelampe: "Mushroom lamp", Væglampe: "Wall lamp", "Spejl med lys": "Mirror with light", Skylampe: "Cloud lamp", Luftballon: "Hot air balloon", "LED-bånd": "LED strip",
  Monstera: "Monstera", Fiolinfigen: "Fiddle leaf fig", Oliventræ: "Olive tree", Palme: "Palm", "Lille plante": "Small plant", Kaktus: "Cactus", Hængeplante: "Hanging plant", Plakat: "Poster", Lærred: "Canvas", Spejl: "Mirror",
  "TV på væg": "TV on the wall", "TV på fod": "TV on a stand", "Lille højttaler": "Small speaker", "Stor højttaler": "Large speaker", Soundbar: "Soundbar", Subwoofer: "Subwoofer", Gulvhøjttaler: "Floor speaker", Loftshøjttaler: "Ceiling speaker", Væghøjttaler: "Wall speaker", "Højttaler i hjørnet": "Corner speaker",
  Køleskab: "Fridge", Kølefryseskab: "Fridge freezer", Fryser: "Freezer", Ovn: "Oven", Mikroovn: "Microwave", Opvaskemaskine: "Dishwasher", Vaskemaskine: "Washing machine", Tørretumbler: "Tumble dryer", Vinkøleskab: "Wine cooler", Kogeplade: "Hob", Emhætte: "Cooker hood", "Emhætte i loftet": "Ceiling hood",
  "Åbent modul": "Open module", "Modul med låger": "Module with doors", Skuffemodul: "Drawer module", Højskab: "Tall cabinet", Overskab: "Wall cabinet", "Skab med fyldninger": "Panelled wardrobe", Hjørneskab: "Corner wardrobe", "Garderobe med bænk": "Lockers with bench", Knagerække: "Coat rack", "Tørrestativ på væg": "Wall drying rack",
  Underskab: "Base cabinet", Vaskeskab: "Sink cabinet", Køkkenø: "Kitchen island", "Køkkenø med vask": "Kitchen island with sink", "Låge til et rum": "Door to a pantry", "Ting på køkkenbordet": "Things on the worktop",
  "Vaskeskab, væghængt": "Wall-hung vanity", "Armatur til badekar": "Bath tap", "Flasker og sæbe": "Bottles and soap", "Niche i væggen": "Wall niche",
  Tremmeseng: "Cot", Juniorseng: "Junior bed", Legetøjsreol: "Toy shelf", "Legetøj · biler": "Toys · cars", "Legetøj · baby": "Toys · baby", "Legetøj · bamser": "Toys · soft toys", Vejtæppe: "Road rug",
  Projektor: "Projector", "Vægtstativ med bænk": "Weight rack with bench", Gåbånd: "Walking pad", Træningsbold: "Exercise ball", Pynt: "Decoration", "Midt på bordet": "Table centrepiece", Skærm: "Screen",
  Gulv: "Floor", Væg: "Wall", Loft: "Ceiling", "På møbel": "On furniture", Hylder: "Shelves", Bøjler: "Hangers", Sko: "Shoes", Rundt: "Round", Højt: "Tall", Lille: "Small", Mellem: "Medium",
};
