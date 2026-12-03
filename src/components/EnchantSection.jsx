import { Fragment, useEffect, useRef, useState } from "react";
import SectionHeading from "./SectionHeading.jsx";
import EnchantStand from "./EnchantStand.jsx";
import { useLenis } from "./SmoothScrollProvider.jsx";
import { useReveal } from "../hooks/useReveal.js";
import { prefersReducedMotion } from "../lib/animation.js";
import {
  ENCHANTMENTS,
  ENCHANT_ITEMS,
  TOOLTIP_ORDER,
  bestOptions,
  bestSelection,
  conflictsWith,
  enchantmentLabel,
  levelName,
} from "../data/enchantments.js";

// Every enchantment in the game, shown as a display room: an armor stand in the
// full enchanted netherite set with the sword in its hand, the other items in
// item frames on the wall around it. Click a piece or a frame and that item's
// enchantments open below: the best combination, the other choices and the rest,
// to enchant yourself. The stand itself (or the book on the wall) shows all items
// at once. Enchantments that rule each other out replace each other, like on an
// anvil.

const ORDER = Object.fromEntries(TOOLTIP_ORDER.map((id, i) => [id, i]));
const TOTAL = Object.keys(ENCHANTMENTS).length;
const ITEM = Object.fromEntries(ENCHANT_ITEMS.map((it) => [it.id, it]));
const BOOK_ICON = "assets/mc/items/enchanted_book.png";

// what the stand wears and holds, and what hangs on the wall to either side
const ON_STAND = ["helmet", "chestplate", "leggings", "boots", "sword"];
const WALL_LEFT = ["pickaxe", "axe", "shovel", "hoe", "fishing_rod", "elytra"];
const WALL_RIGHT = ["spear", "mace", "trident", "bow", "crossbow"];

const byOrder = (a, b) => ORDER[a] - ORDER[b];
const nameOf = (id) => ENCHANTMENTS[id].name;
const activeOf = (selection) => Object.keys(selection).sort(byOrder);

// The list's groups, in this order. Notes only where the heading alone leaves a
// question open.
const GROUPS = [
  { id: "best", title: "Beste Kombination", note: "alles zusammen, jeweils auf der höchsten Stufe" },
  { id: "alternative", title: "Alternativen", note: "je nachdem, was du vorhast" },
  { id: "optional", title: "Optional", note: "Geschmackssache" },
  { id: "other", title: "Sonst noch möglich" },
  { id: "curse", title: "Flüche", note: "bringen nur Nachteile" },
];

// Sorts what fits an item into the groups. It goes by the recommendation alone,
// never by what is picked right now, so a row never jumps away from under the
// pointer. `instead`: for an alternative, the picks of the best combination it
// would take the place of (Sog on the trident: Treue and Entladung).
function sortOut(item) {
  const role = {};
  const instead = {};
  for (const slot of item.best) {
    const [first, ...others] = bestOptions(slot);
    first.forEach((id) => (role[id] = "best"));
    others.flat().forEach((id) => {
      role[id] = "alternative";
      instead[id] = first;
    });
  }
  (item.optional ?? []).forEach((id) => (role[id] = "optional"));
  const group = (id) => (ENCHANTMENTS[id].curse ? "curse" : (role[id] ?? "other"));
  const groups = GROUPS.map((g) => ({ ...g, ids: item.enchantments.filter((id) => group(id) === g.id).sort(byOrder) }));
  return { groups: groups.filter((g) => g.ids.length > 0), instead };
}

// An item's icon. Enchanted items get the game's purple glint: a sheen masked
// to the item's own pixels, not a halo around it.
function ItemIcon({ icon, size, enchanted }) {
  const mask = `url(${icon})`;
  return (
    <span className="ench-icon" style={{ width: size, height: size }}>
      <img className="pixelated" src={icon} width={size} height={size} alt="" draggable={false} />
      <span className="ench-glint" data-on={enchanted || undefined} style={{ WebkitMaskImage: mask, maskImage: mask }} />
    </span>
  );
}

// The in-game tooltip: the item's name, then its enchantments in the game's order.
function Tooltip({ item, selection, as: Tag = "p" }) {
  const active = activeOf(selection);
  return (
    <>
      <Tag className="mc-tooltip__name" data-enchanted={active.length > 0 || undefined}>
        {item.gameName}
      </Tag>
      {active.map((id) => (
        <Tag key={id} className="mc-tooltip__line" data-curse={ENCHANTMENTS[id].curse || undefined}>
          {enchantmentLabel(id, selection[id])}
        </Tag>
      ))}
      {active.length === 0 && <Tag className="mc-tooltip__line mc-tooltip__line--empty">nicht verzaubert</Tag>}
    </>
  );
}

export default function EnchantSection({ level }) {
  const [ref, visible] = useReveal();
  const lenis = useLenis();
  // "all": every item at once; otherwise the id of the item that is open
  const [view, setView] = useState("all");
  // every item starts with its best combination; changes are kept per item
  const [picks, setPicks] = useState(() => Object.fromEntries(ENCHANT_ITEMS.map((item) => [item.id, bestSelection(item)])));
  const [notice, setNotice] = useState("");
  const [reveal, setReveal] = useState(null);
  const panelRef = useRef(null);
  const headingRef = useRef(null);

  const item = view === "all" ? null : ITEM[view];
  const enchanted = (id) => Object.keys(picks[id]).length > 0;
  const standEnchanted = Object.fromEntries(ON_STAND.map((id) => [id, enchanted(id)]));

  // Opening an item (or the overview) from up in the room: from the keyboard,
  // the focus moves to the new heading; with a click or tap, the page scrolls
  // just far enough that the panel's top shows.
  function select(id, event) {
    setView(id);
    setNotice("");
    setReveal({ keyboard: event?.detail === 0, at: Date.now() });
  }

  useEffect(() => {
    if (!reveal) return;
    if (reveal.keyboard) {
      headingRef.current?.focus();
      return;
    }
    // also when the panel's top is above the screen: opening an item from far
    // down the overview swaps a long panel for a shorter one under the reader
    const top = panelRef.current?.getBoundingClientRect().top ?? 0;
    if (top >= 0 && top < window.innerHeight * 0.8) return;
    const y = window.scrollY + top - window.innerHeight * 0.25;
    if (lenis?.current) lenis.current.scrollTo(y);
    else window.scrollTo({ top: y, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }, [reveal, lenis]);

  const frame = (id, { icon, name, pressed, glint }) => (
    <li key={id}>
      <button type="button" className="ench-frame" aria-pressed={pressed} onClick={(e) => select(id, e)}>
        <span className="ench-frame__box">
          <ItemIcon icon={icon} size={48} enchanted={glint} />
        </span>
        <span className="ench-frame__name">{name}</span>
      </button>
    </li>
  );
  const itemFrame = (id) => frame(id, { icon: ITEM[id].icon, name: ITEM[id].name, pressed: view === id, glint: enchanted(id) });

  return (
    <section
      id="verzauberungen"
      ref={ref}
      className={`section reveal ${visible ? "is-visible" : ""}`}
      aria-labelledby="verzauberungen-h"
    >
      <div className="section__inner">
        <SectionHeading level={level} id="verzauberungen-h">
          Verzauberungen
        </SectionHeading>
        <p className="ench-intro">
          Alle {TOTAL} Verzauberungen aus Minecraft, an einer kompletten Netheritausrüstung. Klick auf ein Teil am
          Rüstungsständer oder auf ein Item an der Wand: dann siehst du, was draufpasst und was am besten ist. Ein Klick
          auf den Ständer selbst zeigt alles auf einmal.
        </p>

        <div className="ench-room">
          <ul className="ench-wall ench-wall--left">{WALL_LEFT.map(itemFrame)}</ul>
          <div className="ench-room__stand">
            <EnchantStand enchanted={standEnchanted} selected={view} onPick={(id) => select(id)} />
          </div>
          <ul className="ench-wall ench-wall--right">
            {WALL_RIGHT.map(itemFrame)}
            {frame("all", { icon: BOOK_ICON, name: "Alles zeigen", pressed: view === "all", glint: false })}
          </ul>
        </div>

        <div className="ench-onstand" role="group" aria-label="Am Rüstungsständer">
          <p className="ench-onstand__label">Am Ständer</p>
          {ON_STAND.map((id) => (
            <button
              key={id}
              type="button"
              className="ench-pick"
              aria-pressed={view === id}
              onClick={(e) => select(id, e)}
            >
              <span className="ench-slot">
                <ItemIcon icon={ITEM[id].icon} size={32} enchanted={enchanted(id)} />
              </span>
              <span className="ench-pick__name">{ITEM[id].name}</span>
            </button>
          ))}
        </div>

        <div className="ench-panel" ref={panelRef}>
          {item ? (
            <ItemDetail
              key={item.id}
              item={item}
              selection={picks[item.id]}
              notice={notice}
              headingRef={headingRef}
              onChange={(next, message = "") => {
                setPicks((all) => ({ ...all, [item.id]: next }));
                setNotice(message);
              }}
              onOverview={(e) => select("all", e)}
            />
          ) : (
            <Overview picks={picks} headingRef={headingRef} onOpen={select} />
          )}
        </div>

        <details className="ench-all">
          <summary>Alle {TOTAL} Verzauberungen auf einen Blick</summary>
          <div className="ench-all__scroll">
            <table className="ench-table">
              <thead>
                <tr>
                  <th scope="col">Verzauberung</th>
                  <th scope="col">Max.</th>
                  <th scope="col">Passt auf</th>
                </tr>
              </thead>
              <tbody>
                {Object.keys(ENCHANTMENTS)
                  .sort((a, b) => nameOf(a).localeCompare(nameOf(b), "de"))
                  .map((id) => {
                    const e = ENCHANTMENTS[id];
                    const on = ENCHANT_ITEMS.filter((it) => it.enchantments.includes(id));
                    return (
                      <tr key={id}>
                        <th scope="row">
                          {e.name}
                          {e.curse ? (
                            <span className="ench-mark ench-mark--curse">Fluch</span>
                          ) : (
                            e.treasure && <span className="ench-mark ench-mark--treasure">Schatz</span>
                          )}
                        </th>
                        <td>{levelName(e.max)}</td>
                        <td>{on.length === ENCHANT_ITEMS.length ? "alle Items oben" : on.map((it) => it.name).join(", ")}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          <p className="ench-all__note">
            Schatz: gibt es nicht am Zaubertisch, nur aus Truhen, vom Handeln oder Angeln, manche sogar nur an einem
            einzigen Ort. Stand: Minecraft Java 1.21.11 (gleich in 26.2).
          </p>
        </details>
      </div>
    </section>
  );
}

// Everything at once: every item's tooltip as it is enchanted right now, each
// one opening that item.
function Overview({ picks, headingRef, onOpen }) {
  return (
    <div className="ench-overview">
      <div className="ench-group__head">
        <h3 id="ench-overview-h" ref={headingRef} tabIndex={-1}>
          Alle Items im Überblick
        </h3>
        <p className="ench-group__note">so, wie sie gerade verzaubert sind; anklicken zum Ändern</p>
      </div>
      <ul className="ench-cards" aria-labelledby="ench-overview-h">
        {ENCHANT_ITEMS.map((it) => (
          <li key={it.id}>
            <button type="button" className="ench-card" onClick={(e) => onOpen(it.id, e)}>
              <span className="mc-tooltip">
                <img className="pixelated ench-card__icon" src={it.icon} width="32" height="32" alt="" draggable={false} />
                <Tooltip item={it} selection={picks[it.id]} as="span" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// One item: its tooltip and the two quick buttons on the left, every
// enchantment that fits it on the right, in groups.
function ItemDetail({ item, selection, notice, headingRef, onChange, onOverview }) {
  const { groups, instead } = sortOut(item);
  const active = activeOf(selection);
  const isBest = (() => {
    const best = bestSelection(item);
    const keys = Object.keys(best);
    return keys.length === active.length && keys.every((id) => selection[id] === best[id]);
  })();

  function enchant(id, lvl) {
    const replaced = active.filter((other) => conflictsWith(id, other));
    const next = Object.fromEntries(Object.entries(selection).filter(([other]) => !replaced.includes(other)));
    next[id] = lvl;
    onChange(next, replaced.length ? `${nameOf(id)} ersetzt ${replaced.map(nameOf).join(" und ")}.` : "");
  }

  function remove(id) {
    const next = { ...selection };
    delete next[id];
    onChange(next);
  }

  function row(id) {
    const e = ENCHANTMENTS[id];
    const on = id in selection;
    const rivals = item.enchantments.filter((other) => conflictsWith(id, other));
    const replaces = instead[id];
    const textId = `ench-text-${id}`;
    const insteadId = `ench-instead-${id}`;
    return (
      <li key={id} className="ench-row" data-on={on || undefined} data-curse={e.curse || undefined}>
        <div className="ench-row__head">
          {/* the book is in its slot once the enchantment is on, like in an anvil */}
          <button
            type="button"
            className="ench-row__toggle"
            aria-pressed={on}
            aria-describedby={replaces ? `${insteadId} ${textId}` : textId}
            onClick={() => (on ? remove(id) : enchant(id, e.max))}
          >
            <span className="ench-slot ench-book">
              <img className="pixelated" src={BOOK_ICON} width="32" height="32" alt="" draggable={false} />
            </span>
            <span className="ench-row__name">{e.name}</span>
          </button>
          {replaces && (
            <span className="ench-row__instead" id={insteadId}>
              statt {replaces.map(nameOf).join(" und ")}
            </span>
          )}
          {e.max > 1 && (
            <span className="ench-levels" role="group" aria-label={`${e.name}: Stufe`}>
              {Array.from({ length: e.max }, (_, i) => i + 1).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className="ench-level"
                  aria-pressed={on && selection[id] === lvl}
                  aria-label={`${e.name} ${levelName(lvl)}`}
                  onClick={() => enchant(id, lvl)}
                >
                  {levelName(lvl)}
                </button>
              ))}
            </span>
          )}
        </div>
        <p className="ench-row__text" id={textId}>
          {e.text}
        </p>
        {(e.treasure || rivals.length > 0) && (
          <p className="ench-row__meta">
            {e.treasure && (
              <span>
                {!e.curse && <span className="ench-mark ench-mark--treasure">Schatz</span>} {e.treasure}
              </span>
            )}
            {rivals.length > 0 && (
              <span>
                {/* the one that is on right now stands out: it is why this one is off */}
                Nicht zusammen mit:{" "}
                {rivals.map((r, i) => (
                  <Fragment key={r}>
                    {i > 0 && ", "}
                    {r in selection ? <strong>{nameOf(r)}</strong> : nameOf(r)}
                  </Fragment>
                ))}
                .
              </span>
            )}
          </p>
        )}
      </li>
    );
  }

  return (
    <div className="ench-layout">
      <div className="ench-side">
        <div className="ench-detail__head">
          <span className="ench-slot ench-slot--big">
            <ItemIcon icon={item.icon} size={48} enchanted={active.length > 0} />
          </span>
          <div>
            <h3 ref={headingRef} tabIndex={-1}>
              {item.name}
            </h3>
            <p className="ench-detail__count">
              {item.enchantments.length} von {TOTAL} Verzauberungen passen
            </p>
          </div>
        </div>

        <div className="mc-tooltip" role="group" aria-label={`So sieht es im Spiel aus: ${item.gameName}`}>
          <Tooltip item={item} selection={selection} />
        </div>

        <div className="ench-actions">
          <button
            type="button"
            className="btn btn--small"
            aria-pressed={isBest}
            onClick={() => onChange(bestSelection(item), "Beste Kombination angelegt.")}
          >
            Beste Verzauberungen
          </button>
          <button type="button" className="btn btn--small" onClick={() => onChange({}, "Alle Verzauberungen entfernt.")}>
            Alle entfernen
          </button>
        </div>
        <p className="ench-notice" role="status" aria-live="polite">
          {notice}
        </p>

        <p className="ench-tip">
          <span className="ench-tip__label">Tipp</span>
          {item.tip}
        </p>

        <button type="button" className="ench-back" onClick={onOverview}>
          Alle Items im Überblick
        </button>
      </div>

      <div className="ench-groups">
        {groups.map((g) => (
          <div key={g.id} className="ench-group" data-group={g.id}>
            <div className="ench-group__head">
              <h4 id={`ench-group-${g.id}`}>{g.title}</h4>
              {g.note && <p className="ench-group__note">{g.note}</p>}
            </div>
            <ul className="ench-list" aria-labelledby={`ench-group-${g.id}`}>
              {g.ids.map(row)}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
