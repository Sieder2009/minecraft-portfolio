import { useState } from "react";
import SectionHeading from "./SectionHeading.jsx";
import { useReveal } from "../hooks/useReveal.js";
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

// Every enchantment in the game, item by item: pick an item, see the best
// combination for it and everything else that fits, and enchant it yourself.
// Enchantments that rule each other out replace each other, like on an anvil.

const ORDER = Object.fromEntries(TOOLTIP_ORDER.map((id, i) => [id, i]));
const TOTAL = Object.keys(ENCHANTMENTS).length;
const FIRST_ITEM = "sword";

const optionLabel = (ids) => ids.map((id) => enchantmentLabel(id, ENCHANTMENTS[id].max)).join(" + ");
const names = (ids) => ids.map((id) => ENCHANTMENTS[id].name).join(", ");

// how an enchantment stands for one item: the best pick, the other choice for a
// place, a matter of taste, or just possible
function roles(item) {
  const role = {};
  for (const slot of item.best) {
    const [first, ...others] = bestOptions(slot);
    first.forEach((id) => (role[id] = "best"));
    others.flat().forEach((id) => (role[id] = "alternative"));
  }
  (item.optional ?? []).forEach((id) => (role[id] = "optional"));
  return role;
}
const RANK = { best: 0, alternative: 1, optional: 2 };
const ROLE_TAG = { best: "Empfohlen", alternative: "Alternative", optional: "Optional" };

export default function EnchantSection({ level }) {
  const [ref, visible] = useReveal();
  const [itemId, setItemId] = useState(FIRST_ITEM);
  // every item starts with its best combination; changes are kept per item
  const [picks, setPicks] = useState(() => Object.fromEntries(ENCHANT_ITEMS.map((item) => [item.id, bestSelection(item)])));
  const [notice, setNotice] = useState("");

  const item = ENCHANT_ITEMS.find((i) => i.id === itemId);
  const selection = picks[item.id];
  const role = roles(item);
  const rank = (id) => (ENCHANTMENTS[id].curse ? 4 : (RANK[role[id]] ?? 3));
  const list = [...item.enchantments].sort((a, b) => rank(a) - rank(b) || ORDER[a] - ORDER[b]);
  const active = Object.keys(selection).sort((a, b) => ORDER[a] - ORDER[b]);
  const isBest = (() => {
    const best = bestSelection(item);
    const keys = Object.keys(best);
    return keys.length === active.length && keys.every((id) => selection[id] === best[id]);
  })();

  function change(next, message = "") {
    setPicks((all) => ({ ...all, [item.id]: next }));
    setNotice(message);
  }

  function enchant(id, lvl) {
    const replaced = active.filter((other) => conflictsWith(id, other));
    const next = Object.fromEntries(Object.entries(selection).filter(([other]) => !replaced.includes(other)));
    next[id] = lvl;
    change(next, replaced.length ? `${ENCHANTMENTS[id].name} ersetzt ${replaced.map((r) => ENCHANTMENTS[r].name).join(" und ")}.` : "");
  }

  function remove(id) {
    const next = { ...selection };
    delete next[id];
    change(next);
  }

  function pickItem(id) {
    setItemId(id);
    setNotice("");
  }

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
          Alle {TOTAL} Verzauberungen aus Minecraft. Such dir ein Item aus: oben steht die beste Kombination, darunter alles,
          was sonst noch draufpasst. Probier selbst aus, was sich verträgt.
        </p>

        <div className="ench-picker" role="group" aria-label="Item wählen">
          {ENCHANT_ITEMS.map((it) => (
            <button
              key={it.id}
              type="button"
              className="ench-pick"
              aria-pressed={it.id === item.id}
              onClick={() => pickItem(it.id)}
            >
              <img
                className={`pixelated ${Object.keys(picks[it.id]).length ? "armor-icon--enchanted" : ""}`}
                src={it.icon}
                width="32"
                height="32"
                alt=""
                draggable={false}
              />
              <span>{it.name}</span>
            </button>
          ))}
        </div>

        <div className="ench-layout">
          <div className="ench-side">
            <div className="ench-preview">
              <span className={`ench-icon ${active.length ? "is-enchanted" : ""}`}>
                <img className="pixelated" src={item.icon} width="96" height="96" alt="" draggable={false} />
                <span
                  className="ench-icon__glint"
                  style={{ WebkitMaskImage: `url(${item.icon})`, maskImage: `url(${item.icon})` }}
                />
              </span>
              <div className="mc-tooltip" role="group" aria-label={`So sieht es im Spiel aus: ${item.gameName}`}>
                <p className="mc-tooltip__name" data-enchanted={active.length > 0 || undefined}>
                  {item.gameName}
                </p>
                {active.map((id) => (
                  <p key={id} className="mc-tooltip__line" data-curse={ENCHANTMENTS[id].curse || undefined}>
                    {enchantmentLabel(id, selection[id])}
                  </p>
                ))}
                {active.length === 0 && <p className="mc-tooltip__line mc-tooltip__line--empty">nicht verzaubert</p>}
              </div>
            </div>

            <div className="ench-actions">
              <button
                type="button"
                className="btn btn--small"
                aria-pressed={isBest}
                onClick={() => change(bestSelection(item), "Beste Kombination angelegt.")}
              >
                Beste Verzauberungen
              </button>
              <button type="button" className="btn btn--small" onClick={() => change({}, "Alle Verzauberungen entfernt.")}>
                Alle entfernen
              </button>
            </div>
            <p className="ench-notice" role="status" aria-live="polite">
              {notice}
            </p>

            <div className="ench-best">
              <h3>Beste Kombination</h3>
              <ul className="ench-best__list">
                {item.best.map((slot) => {
                  const [first, ...others] = bestOptions(slot);
                  return (
                    <li key={first.join("+")}>
                      <strong>{optionLabel(first)}</strong>
                      {others.length > 0 && <span className="ench-best__or"> oder {others.map(optionLabel).join(" oder ")}</span>}
                    </li>
                  );
                })}
              </ul>
              {item.optional && (
                <p className="ench-best__optional">
                  Optional: {item.optional.map((id) => enchantmentLabel(id, ENCHANTMENTS[id].max)).join(", ")}
                </p>
              )}
              <p className="ench-best__tip">{item.tip}</p>
            </div>
          </div>

          <ul className="ench-list" aria-label={`Alle Verzauberungen für ${item.name}`}>
            {list.map((id) => {
              const e = ENCHANTMENTS[id];
              const on = id in selection;
              const rivals = item.enchantments.filter((other) => conflictsWith(id, other));
              const blocked = !on && active.some((other) => conflictsWith(id, other));
              const tag = e.curse ? "Fluch" : ROLE_TAG[role[id]];
              return (
                <li
                  key={id}
                  className="ench-row"
                  data-on={on || undefined}
                  data-blocked={blocked || undefined}
                  data-role={e.curse ? "curse" : role[id]}
                >
                  <div className="ench-row__head">
                    <label className="ench-row__toggle">
                      <input type="checkbox" checked={on} onChange={() => (on ? remove(id) : enchant(id, e.max))} />
                      <span className="ench-row__name">{e.name}</span>
                    </label>
                    {tag && <span className="ench-tag">{tag}</span>}
                    {e.treasure && !e.curse && (
                      <span className="ench-tag ench-tag--treasure" title={e.treasure}>
                        Schatz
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
                  <p className="ench-row__text">{e.text}</p>
                  {(e.treasure || rivals.length > 0) && (
                    <p className="ench-row__meta">
                      {e.treasure && <span>{e.treasure}</span>}
                      {rivals.length > 0 && <span>Nicht zusammen mit: {names(rivals)}.</span>}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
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
                  .sort((a, b) => ENCHANTMENTS[a].name.localeCompare(ENCHANTMENTS[b].name, "de"))
                  .map((id) => {
                    const e = ENCHANTMENTS[id];
                    const on = ENCHANT_ITEMS.filter((it) => it.enchantments.includes(id));
                    return (
                      <tr key={id}>
                        <th scope="row">
                          {e.name}
                          {e.curse ? <span className="ench-tag">Fluch</span> : e.treasure && <span className="ench-tag ench-tag--treasure">Schatz</span>}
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
